include!("../player/engine.rs");
use std::{
    fs::OpenOptions,
    os::unix::{
        ffi::OsStrExt,
        fs::{FileExt, OpenOptionsExt},
    },
    sync::{
        Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering::*},
        mpsc::*,
    },
    time::Duration,
};

// One AppKit player per process. Signal before draining the mpv context.
static QUITTING: AtomicBool = AtomicBool::new(false);
#[unsafe(no_mangle)]
pub extern "C" fn r3_quit() {
    QUITTING.store(true, Release);
}
static LAST: Mutex<Option<Source>> = Mutex::new(None);
impl Source {
    fn restart(&self) -> Self {
        Self {
            size: self.size,
            #[cfg(feature = "places")]
            key: self.key.clone(),
            offset: 0.into(),
            cancel: false.into(),
            tx: self.tx.clone(),
        }
    }
}
static NEXT: AtomicUsize = AtomicUsize::new(1);
static REQUEST: Mutex<Option<(usize, std::path::PathBuf, Option<String>)>> = Mutex::new(None);
static LIVE: AtomicUsize = AtomicUsize::new(0);
struct Guard;
impl Drop for Guard {
    fn drop(&mut self) {
        LIVE.fetch_sub(1, SeqCst);
    }
}
struct Source {
    #[cfg(feature = "places")]
    key: Option<String>,
    size: i64,
    offset: std::sync::atomic::AtomicI64,
    cancel: AtomicBool,
    tx: Sender<(u64, usize, Sender<Vec<u8>>)>,
}
#[cfg(test)]
fn source(path: std::path::PathBuf, limit: Duration, delay: Duration) -> Option<Source> {
    checked_source(path, limit, delay, None)
}
fn checked_source(
    path: std::path::PathBuf,
    limit: Duration,
    delay: Duration,
    _expected: Option<String>,
) -> Option<Source> {
    if LIVE.fetch_add(1, SeqCst) >= 4 {
        LIVE.fetch_sub(1, SeqCst);
        return None;
    }
    let guard = Guard;
    let (meta, ready) = channel();
    let (tx, rx) = channel::<(u64, usize, Sender<Vec<u8>>)>();
    std::thread::Builder::new()
        .spawn(move || {
            let _guard = guard;
            std::thread::sleep(delay);
            let Ok(file) = OpenOptions::new().read(true).custom_flags(4).open(&path) else {
                return;
            }; // Darwin O_NONBLOCK
            let Ok(m) = file.metadata() else { return };
            #[cfg(feature = "collection")]
            if let Some(key) = _expected {
                if !collection::matches(&path, &m, &key) {
                    return;
                }
            }
            #[cfg(feature = "places")]
            let info = (m.len() as i64, place_key(&path, &m));
            #[cfg(not(feature = "places"))]
            let info = m.len() as i64;
            if !m.is_file() || meta.send(info).is_err() {
                return;
            }
            for (off, n, reply) in rx {
                let mut data = vec![0; n];
                let Ok(count) = file.read_at(&mut data, off) else {
                    break;
                };
                data.truncate(count);
                let _ = reply.send(data);
            }
        })
        .ok()?;
    let info = {
        let start = std::time::Instant::now();
        loop {
            if QUITTING.load(Acquire) {
                return None;
            }
            let left = limit.checked_sub(start.elapsed())?;
            match ready.recv_timeout(left.min(Duration::from_millis(20))) {
                Ok(n) => break n,
                Err(RecvTimeoutError::Disconnected) => return None,
                _ => (),
            }
        }
    };
    Some(Source {
        #[cfg(feature = "places")]
        size: info.0,
        #[cfg(feature = "places")]
        key: info.1,
        #[cfg(not(feature = "places"))]
        size: info,
        offset: 0.into(),
        cancel: false.into(),
        tx,
    })
}
unsafe extern "C" fn read(p: Handle, buf: *mut c_char, len: u64) -> i64 {
    let s = unsafe { &*p.cast::<Source>() };
    let (tx, rx) = channel();
    if s.tx
        .send((
            s.offset.load(Relaxed) as u64,
            len.min(1024 * 1024) as usize,
            tx,
        ))
        .is_err()
    {
        return -1;
    }
    for _ in 0..80 {
        if QUITTING.load(Acquire) || s.cancel.load(Acquire) {
            return -1;
        }
        match rx.recv_timeout(Duration::from_millis(25)) {
            Ok(data) => {
                if data.is_empty() && len > 0 && s.offset.load(Relaxed) < s.size {
                    return -1;
                }
                unsafe { ptr::copy_nonoverlapping(data.as_ptr(), buf.cast(), data.len()) };
                s.offset.fetch_add(data.len() as i64, Relaxed);
                return data.len() as i64;
            }
            Err(RecvTimeoutError::Disconnected) => return -1,
            _ => (),
        }
    }
    -1
}
unsafe extern "C" fn seek(p: Handle, pos: i64) -> i64 {
    if pos < 0 {
        return -1;
    }
    unsafe { (*p.cast::<Source>()).offset.store(pos, Relaxed) };
    pos
}
unsafe extern "C" fn size(p: Handle) -> i64 {
    unsafe { (*p.cast::<Source>()).size }
}
unsafe extern "C" fn cancel(p: Handle) {
    unsafe { (*p.cast::<Source>()).cancel.store(true, Release) }
}
unsafe extern "C" fn close(p: Handle) {
    unsafe { drop(Box::from_raw(p.cast::<Source>())) }
}
#[repr(C)]
struct Info {
    cookie: Handle,
    read: unsafe extern "C" fn(Handle, *mut c_char, u64) -> i64,
    seek: unsafe extern "C" fn(Handle, i64) -> i64,
    size: unsafe extern "C" fn(Handle) -> i64,
    close: unsafe extern "C" fn(Handle),
    cancel: unsafe extern "C" fn(Handle),
}
type Open = unsafe extern "C" fn(Handle, *mut c_char, *mut Info) -> i32;
unsafe extern "C" {
    fn mpv_stream_cb_add_ro(h: Handle, k: *const c_char, p: Handle, f: Open) -> i32;
}
unsafe extern "C" fn open(_: Handle, url: *mut c_char, info: *mut Info) -> i32 {
    let uri = unsafe { CStr::from_ptr(url) }.to_bytes();
    let (id_for_open, path, expected) = {
        let mut slot = REQUEST.lock().unwrap();
        let Some((id, _, _)) = slot.as_ref() else {
            return -13;
        };
        if uri != format!("tfmedia://{id}").as_bytes() {
            return -13;
        }
        slot.take().unwrap()
    };
    let Some(s) = (if path.as_os_str().is_empty() {
        LAST.lock().unwrap().as_ref().map(Source::restart)
    } else {
        *LAST.lock().unwrap() = None;
        let delay = if std::env::var_os("TF_R2_SERIES").is_some()
            && std::env::var_os("TF_R3_STALL").is_some()
        {
            eprintln!("STALL open 6000ms");
            Duration::from_secs(6)
        } else {
            Duration::ZERO
        };
        checked_source(path, Duration::from_secs(2), delay, expected)
    }) else {
        return -13;
    };
    unsafe {
        let mut last = LAST.lock().unwrap();
        if NEXT.load(SeqCst) != id_for_open + 1 {
            return -13;
        }
        *last = Some(s.restart());
        info.write(Info {
            cookie: Box::into_raw(Box::new(s)).cast(),
            read,
            seek,
            size,
            close,
            cancel,
        })
    };
    0
}
#[unsafe(no_mangle)]
unsafe extern "C" fn r3_create(quiet: bool) -> Handle {
    unsafe {
        let h = tf_create(quiet);
        if !h.is_null() && mpv_stream_cb_add_ro(h, c"tfmedia".as_ptr(), ptr::null_mut(), open) < 0 {
            mpv_terminate_destroy(h);
            return ptr::null_mut();
        }
        h
    }
}
#[unsafe(no_mangle)]
unsafe extern "C" fn r3_open(h: Handle, file: *const c_char) -> i32 {
    unsafe { r3_enqueue(h, file, false) }
}

#[unsafe(no_mangle)]
unsafe extern "C" fn r3_enqueue(h: Handle, file: *const c_char, append: bool) -> i32 {
    let path = std::path::PathBuf::from(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(file) }.to_bytes(),
    ));
    if !path.as_os_str().is_empty() && !path.is_absolute() {
        return -1;
    }
    let id = NEXT.fetch_add(1, SeqCst);
    #[cfg(feature = "collection")]
    let expected = collection::EXPECTED.lock().unwrap().take();
    #[cfg(not(feature = "collection"))]
    let expected = None;
    *REQUEST.lock().unwrap() = Some((id, path, expected));
    let uri = CString::new(format!("tfmedia://{id}")).unwrap();
    unsafe { send(h, &[c"loadfile", &uri, if append {c"append"} else {c"replace"}]) }
}
#[test]
fn stalled_open() {
    let t = std::time::Instant::now();
    assert!(
        source(
            "/dev/null".into(),
            Duration::from_millis(50),
            Duration::from_secs(4)
        )
        .is_none()
    );
    assert!(t.elapsed() < Duration::from_millis(400));
    assert!(
        source(
            std::env::current_exe().unwrap(),
            Duration::from_secs(1),
            Duration::ZERO
        )
        .is_some()
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn r3_discard() {
    NEXT.fetch_add(1, SeqCst);
    *REQUEST.lock().unwrap() = None;
    *LAST.lock().unwrap() = None;
}
