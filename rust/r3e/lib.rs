include!("../r3/stream.rs");
use std::{
    fs::{self, File},
    io::{Read, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};
use tonfeld_core::{MAX_PROFILE, Profile, file_key};

fn place_key(path: &Path, m: &fs::Metadata) -> Option<String> {
    let real = path.canonicalize().ok()?;
    let check = real.metadata().ok()?;
    if (m.dev(), m.ino()) != (check.dev(), check.ino()) {
        return None;
    }
    let ms = m.mtime() as f64 * 1000.0 + m.mtime_nsec() as f64 / 1e6;
    Some(file_key(
        real.to_str()?,
        &format!("{}:{}:{}:{}", m.dev(), m.ino() as f64, m.size() as f64, ms),
    ))
}
struct Places {
    _lock: File,
    path: PathBuf,
    profile: Profile,
    key: Option<String>,
    gif: bool,
    dirty: bool,
}
static STORE: Mutex<Option<Places>> = Mutex::new(None);
impl Places {
    fn load(dir: &Path) -> Option<Self> {
        fs::create_dir_all(dir).ok()?;
        let lock = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .mode(0o600)
            .open(dir.join("places.lock"))
            .ok()?;
        lock.try_lock().ok()?;
        let path = dir.join("playback-places.json");
        let profile = match File::open(&path) {
            Ok(f) => {
                let mut bytes = Vec::new();
                f.take(MAX_PROFILE as u64 + 1)
                    .read_to_end(&mut bytes)
                    .ok()?;
                Profile::parse(&bytes).ok()?
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Profile::empty(),
            _ => return None,
        };
        Some(Self {
            _lock: lock,
            path,
            profile,
            key: None,
            gif: false,
            dirty: false,
        })
    }
    fn save(&mut self) -> std::io::Result<()> {
        if !self.dirty {
            return Ok(());
        }
        let bytes = serde_json::to_vec(&self.profile)?;
        if bytes.len() > MAX_PROFILE {
            return Err(std::io::Error::other("limit"));
        }
        let tmp = self
            .path
            .with_extension(format!("{}.tmp", std::process::id()));
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&tmp)?;
        if let Err(e) = f
            .write_all(&bytes)
            .and_then(|_| fs::rename(&tmp, &self.path))
        {
            let _ = fs::remove_file(tmp);
            return Err(e);
        }
        self.dirty = false;
        Ok(())
    }
}
#[unsafe(no_mangle)]
unsafe extern "C" fn places_init(path: *const c_char) -> bool {
    if path.is_null() {
        return false;
    }
    let p = Path::new(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(path) }.to_bytes(),
    ));
    let mut store = STORE.lock().unwrap();
    *store = Places::load(p);
    store.is_some()
}
#[unsafe(no_mangle)]
extern "C" fn places_begin(duration: i64, gif: bool) -> i64 {
    let mut guard = STORE.lock().unwrap();
    let Some(s) = guard.as_mut() else { return -1 };
    s.key = LAST.lock().unwrap().as_ref().and_then(|x| x.key.clone());
    s.gif = gif;
    let Some(key) = &s.key else { return -1 };
    s.profile.resume_at(key, duration.max(0) as u64, gif) as i64
}
#[unsafe(no_mangle)]
extern "C" fn places_op(op: i32, value: i64) -> i64 {
    let mut guard = STORE.lock().unwrap();
    let Some(s) = guard.as_mut() else { return -1 };
    if op == 3 {
        return if s.save().is_ok() { 1 } else { -1 };
    }
    if op == 4 {
        return s.profile.enabled() as i64;
    }
    if op == 5 {
        s.profile.toggle();
        s.dirty = true;
        return if s.save().is_ok() { 1 } else { -1 };
    }
    let Some(key) = &s.key else { return -1 };
    if value < 0 {
        return -1;
    }
    if op == 6 {
        return s
            .profile
            .marks(key)
            .get(value as usize)
            .map_or(-1, |m| *m as i64);
    }
    if !(0..=2).contains(&op) || op == 0 && s.gif {
        return 0;
    }
    match s.profile.update(key, value as u64, op as u8) {
        Ok(changed) => {
            s.dirty |= changed;
            changed as i64
        }
        Err(_) => -1,
    }
}

#[cfg(feature="collection")]
#[path="../r3f/collection.rs"]
mod collection;

#[cfg(feature = "collection")]
#[path = "../r3i/export.rs"]
mod extract;

#[cfg(feature = "collection")]
#[path = "../r3k/books.rs"]
mod books;

pub mod quality;
