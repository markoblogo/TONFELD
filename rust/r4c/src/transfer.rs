use super::*;
use std::io::{Read, Write};

fn stream(mut input: File, mut target: impl Write, expected: &str) -> R<()> {
    let mut sha = Sha256::new();
    let mut buf = [0; 65536];
    let mut bytes = 0u64;
    loop {
        let n = input.read(&mut buf).map_err(|_| "SOURCE_CHANGED")?;
        if n == 0 {
            break;
        }
        bytes += n as u64;
        if bytes > 16 * 1024 * 1024 * 1024 {
            return Err("SIZE_LIMIT");
        }
        sha.update(&buf[..n]);
        target.write_all(&buf[..n]).map_err(|_| "WRITE_FAILED")?;
    }
    if format!("{:x}", sha.finalize()) != expected {
        return Err("SOURCE_CHANGED");
    }
    Ok(())
}

pub(super) fn receive(a: &[String]) -> R<()> {
    let root = Path::new(&a[0]);
    let parent = dir(root, &a[1])?;
    let hash = &a[3];
    if hash.len() != 64
        || !hash.bytes().all(|b| b.is_ascii_hexdigit())
        || !matches!(a[4].as_str(), "webm" | "mp4" | "mov" | "mkv")
    {
        return Err("INVALID_INPUT");
    }
    let dst = format!("{}.{}", hash, a[4]);
    let source = Path::new(&a[2]);
    if source.canonicalize().ok().as_deref() != Some(source) {
        return Err("SOURCE_CHANGED");
    }
    let input = regular(source)?;
    let temp = format!(".partial-{}-{}", std::process::id(), hash);
    let out = OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(root.join(&temp))
        .map_err(|_| "STAGING_FAILED")?;
    let fd = parent.as_raw_fd();
    let from = name(&temp)?;
    let to = name(&dst)?;
    let publish = || -> R<()> {
        stream(input, &out, hash)?;
        out.sync_all().map_err(|_| "WRITE_FAILED")?;
        dir(root, &a[1])?;
        if unsafe { libc::renameatx_np(fd, from.as_ptr(), fd, to.as_ptr(), libc::RENAME_EXCL) } != 0
            && io::Error::last_os_error().kind() != io::ErrorKind::AlreadyExists
        {
            return Err("COMMIT_FAILED");
        }
        parent.sync_all().map_err(|_| "COMMIT_UNCONFIRMED")?;
        stream(regular(&root.join(dst))?, io::sink(), hash)?;
        dir(root, &a[1])?;
        Ok(())
    };
    let result = publish();
    unsafe {
        libc::unlinkat(fd, from.as_ptr(), 0);
    }
    result
}
