#[cfg(feature="browser")]
mod browser;
#[cfg(feature="transfer")]
mod transfer;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    env,
    ffi::CString,
    fs::{self, File, OpenOptions},
    io,
    os::unix::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawFd,
    },
    path::{Path, PathBuf},
    process::{Command, exit},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
type R<T> = Result<T, &'static str>;
static STOP: AtomicBool = AtomicBool::new(false);
extern "C" fn cancel(_: i32) {
    STOP.store(true, Ordering::Relaxed)
}
fn regular(p: &Path) -> R<File> {
    let f = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(p)
        .map_err(|_| "MISSING_OUTPUT")?;
    let m = f.metadata().map_err(|_| "INVALID_OUTPUT")?;
    if !m.is_file() || m.nlink() != 1 || m.len() == 0 {
        return Err("INVALID_OUTPUT");
    }
    Ok(f)
}
fn dir(p: &Path, key: &str) -> R<File> {
    if p.canonicalize().ok().as_deref() != Some(p) {
        return Err("VOLUME_CHANGED");
    }
    let f = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
        .open(p)
        .map_err(|_| "VOLUME_CHANGED")?;
    let m = f.metadata().map_err(|_| "VOLUME_CHANGED")?;
    if format!("{}:{}", m.dev(), m.ino()) != key {
        return Err("VOLUME_CHANGED");
    }
    Ok(f)
}
fn name(s: &str) -> R<CString> {
    if s.is_empty() || s == "." || s == ".." || s.contains('/') {
        return Err("INVALID_OUTPUT");
    }
    CString::new(s).map_err(|_| "INVALID_OUTPUT")
}
fn publish(a: &[String], verify: bool) -> R<()> {
    let root = Path::new(&a[0]);
    let parent = dir(root, &a[1])?;
    let src = name(&a[2])?;
    let dst = name(&a[4])?;
    if (verify && a[2] != a[4])
        || (!verify && !a[2].starts_with(".partial-"))
        || a[4].starts_with('.')
    {
        return Err("INVALID_OUTPUT");
    }
    let stage = root.join(&a[2]);
    let fd = dir(&stage, &a[3])?;
    let (receipt, list, key) = match a[5].as_str() {
        "inspection" => ("manifest.json", "files", "path"),
        "range" => ("receipt.json", "outputs", "name"),
        _ => return Err("INVALID_OUTPUT"),
    };
    let mut f = regular(&stage.join(receipt))?;
    if f.metadata().map_err(|_| "INVALID_OUTPUT")?.len() > 16777216 {
        return Err("INVALID_OUTPUT");
    }
    let mut raw = Vec::new();
    io::copy(&mut f, &mut raw).map_err(|_| "READ_ERROR")?;
    if format!("{:x}", Sha256::digest(&raw)) != a[6] {
        return Err("RECEIPT_CHANGED");
    }
    let v: Value = serde_json::from_slice(&raw).map_err(|_| "INVALID_RECEIPT")?;
    let rows = v[list].as_array().ok_or("INVALID_RECEIPT")?;
    if rows.is_empty() || rows.len() > 51 {
        return Err("INVALID_RECEIPT");
    }
    let mut seen = std::collections::BTreeSet::new();
    for row in rows {
        let n = row[key].as_str().ok_or("INVALID_OUTPUT")?;
        name(n)?;
        if !seen.insert(n) || n == receipt {
            return Err("INVALID_OUTPUT");
        }
        let mut file = regular(&stage.join(n))?;
        let mut h = Sha256::new();
        let size = io::copy(&mut file, &mut h).map_err(|_| "READ_ERROR")?;
        if row["bytes"] != size || row["sha256"] != format!("{:x}", h.finalize()) {
            return Err("OUTPUT_CHANGED");
        }
        file.sync_all().map_err(|_| "SYNC_FAILED")?;
    }
    if fs::read_dir(&stage).map_err(|_| "READ_ERROR")?.count() != seen.len() + 1 {
        return Err("UNEXPECTED_OUTPUT");
    }
    f.sync_all().map_err(|_| "SYNC_FAILED")?;
    fd.sync_all().map_err(|_| "SYNC_FAILED")?;
    dir(root, &a[1])?;
    dir(&stage, &a[3])?;
    if verify {
        parent.sync_all().map_err(|_| "COMMIT_UNCONFIRMED")?;
        return Ok(());
    }
    let d = parent.as_raw_fd();
    if unsafe { libc::renameatx_np(d, src.as_ptr(), d, dst.as_ptr(), libc::RENAME_EXCL) } != 0 {
        return Err(
            if io::Error::last_os_error().kind() == io::ErrorKind::AlreadyExists {
                "DESTINATION_EXISTS"
            } else {
                "COMMIT_FAILED"
            },
        );
    }
    parent.sync_all().map_err(|_| "COMMIT_UNCONFIRMED")?;
    dir(root, &a[1])?;
    dir(&root.join(&a[4]), &a[3])?;
    Ok(())
}
fn run(a: &[String]) -> R<()> {
    let tool = match a[0].as_str() {
        "ffmpeg" | "ffprobe" => &a[0],
        _ => return Err("INVALID_TOOL"),
    };
    let exe: PathBuf = env::current_exe()
        .map_err(|_| "NO_RUNTIME")?
        .parent()
        .ok_or("NO_RUNTIME")?
        .join("native/runtime/darwin-arm64/bin")
        .join(tool);
    let timeout = a[1]
        .parse::<u64>()
        .map_err(|_| "INVALID_TIMEOUT")?
        .clamp(1, 300000);
    unsafe {
        libc::signal(libc::SIGTERM, cancel as *const () as usize);
    }
    let parent = unsafe { libc::getppid() };
    if parent <= 1 {
        return Err("INTERRUPTED");
    }
    let mut child = Command::new(exe)
        .args(&a[2..])
        .spawn()
        .map_err(|_| "TOOL_UNAVAILABLE")?;
    let started = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            exit(status.code().unwrap_or(1))
        }
        if STOP.load(Ordering::Relaxed)
            || unsafe { libc::getppid() } != parent
            || started.elapsed() >= Duration::from_millis(timeout)
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err("STOPPED");
        }
        std::thread::sleep(Duration::from_millis(12));
    }
}
fn main() {
    let a: Vec<_> = env::args().skip(1).collect();
    let r = match a.first().map(String::as_str) {
        #[cfg(feature="transfer")]
        Some("receive") if a.len()==6 => transfer::receive(&a[1..]),
        #[cfg(feature="browser")]
        Some("pending") if a.len()==2 => browser::pending(Path::new(&a[1])),
        #[cfg(feature="browser")]
        Some("flat") if a.len()==8 => browser::flat(&a[1..]),
        #[cfg(feature="browser")]
        Some("stream") if a.len()==5 => browser::stream(&a[1..]),
        #[cfg(feature="browser")]
        Some("take") if a.len()==4 => browser::take(&a[1..]),
        #[cfg(feature="browser")]
        Some("publish") if a.len()==6 => browser::publish_media(&a[1..]),
        Some("commit") if a.len() == 8 => publish(&a[1..], false),
        Some("verify") if a.len() == 8 => publish(&a[1..], true),
        Some("run") if a.len() >= 4 => run(&a[1..]),
        _ => Err("INVALID_COMMAND"),
    };
    if let Err(code) = r {
        eprintln!("{code}");
        exit(1)
    }
}
