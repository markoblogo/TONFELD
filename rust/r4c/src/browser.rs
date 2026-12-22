use super::*;
use std::io::{Read, Seek, Write};
use std::os::fd::FromRawFd;

fn checked(p: &Path) -> R<File> {
    if p.canonicalize().ok().as_deref() != Some(p) {
        return Err("INVALID_TAKE");
    }
    let f = regular(p).map_err(|_| "INVALID_TAKE")?;
    if f.metadata().map_err(|_| "INVALID_TAKE")?.uid() != unsafe { libc::geteuid() } {
        return Err("INVALID_TAKE");
    }
    Ok(f)
}
fn uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}
fn receipt(folder: &Path, record: bool) -> R<Value> {
    let f = checked(&folder.join("source.json"))?;
    let mut raw = Vec::new();
    f.take(1 << 20)
        .read_to_end(&mut raw)
        .map_err(|_| "INVALID_TAKE")?;
    if raw.len() >= 1 << 20 {
        return Err("INVALID_TAKE");
    }
    let r: Value = serde_json::from_slice(&raw).map_err(|_| "INVALID_TAKE")?;
    if r["schema"] != "tonfeld-browser/1"
        || record && (r["kind"] != "record" || r["name"] != "recording.webm")
    {
        return Err("INVALID_TAKE");
    }
    let n = r["name"].as_str().ok_or("INVALID_TAKE")?;
    name(n)?;
    if n.starts_with('.') || n == "source.json" {
        return Err("INVALID_TAKE");
    }
    let path = folder.join(n);
    let mut file = checked(&path)?;
    let st = file.metadata().map_err(|_| "INVALID_TAKE")?;
    if r["bytes"] != st.len() {
        return Err("TAKE_CHANGED");
    }
    let mut h = Sha256::new();
    let count = io::copy(&mut file, &mut h).map_err(|_| "READ_ERROR")?;
    let now = checked(&path)?.metadata().map_err(|_| "INVALID_TAKE")?;
    if count != st.len()
        || st.ino() != now.ino()
        || st.dev() != now.dev()
        || st.len() != now.len()
        || r["sha256"] != format!("{:x}", h.finalize())
    {
        return Err("TAKE_CHANGED");
    }
    if !record {
        file.sync_all().map_err(|_| "SYNC_FAILED")?
    }
    Ok(r)
}
pub(super) fn take(a: &[String]) -> R<()> {
    if !uuid(&a[1]) || !uuid(&a[2]) {
        return Err("TAKE_IDS_REQUIRED");
    }
    let folder = Path::new(&a[0])
        .join("Output/Browser")
        .join(&a[1])
        .join(format!("record-{}", a[2]));
    let r = receipt(&folder, true)?;
    println!(
        "{}",
        serde_json::json!({"space":a[1],"jobId":a[2],"file":folder.join("recording.webm"),"bytes":r["bytes"],"sha256":r["sha256"]})
    );
    Ok(())
}
pub(super) fn publish_media(a: &[String]) -> R<()> {
    let root = Path::new(&a[0]);
    let parent = dir(root, &a[1])?;
    let src = name(&a[2])?;
    let dst = name(&a[4])?;
    let stage = root.join(&a[2]);
    let folder = dir(&stage, &a[3])?;
    let r = receipt(&stage, false)?;
    let kind = r["kind"].as_str().ok_or("INVALID_TAKE")?;
    let id = a[4]
        .strip_prefix(&format!("{kind}-"))
        .ok_or("INVALID_OUTPUT")?;
    if !uuid(id)
        || !kind.bytes().all(|b| b.is_ascii_alphabetic())
        || kind.is_empty()
        || !(a[2].starts_with(".partial-") || a[2].starts_with(".restore-") && kind == "record")
        || kind == "record" && r["name"] != "recording.webm"
    {
        return Err("INVALID_OUTPUT");
    }
    checked(&stage.join("source.json"))?
        .sync_all()
        .map_err(|_| "SYNC_FAILED")?;
    folder.sync_all().map_err(|_| "SYNC_FAILED")?;
    dir(root, &a[1])?;
    dir(&stage, &a[3])?;
    let fd = parent.as_raw_fd();
    if unsafe { libc::renameatx_np(fd, src.as_ptr(), fd, dst.as_ptr(), libc::RENAME_EXCL) } != 0 {
        return Err(
            if io::Error::last_os_error().kind() == io::ErrorKind::AlreadyExists {
                "DESTINATION_EXISTS"
            } else {
                "COMMIT_FAILED"
            },
        );
    }
    parent.sync_all().map_err(|_| "COMMIT_UNCONFIRMED")?;
    dir(&root.join(&a[4]), &a[3])?;
    Ok(())
}
pub(super) fn stream(a: &[String]) -> R<()> {
    let folder = dir(Path::new(&a[0]), &a[1])?;
    let n = name(&a[2])?;
    let cap = a[3]
        .parse::<u64>()
        .map_err(|_| "SIZE_LIMIT")?
        .min(4u64 << 30);
    let fd = unsafe {
        libc::openat(
            folder.as_raw_fd(),
            n.as_ptr(),
            libc::O_CREAT | libc::O_EXCL | libc::O_NOFOLLOW | libc::O_WRONLY,
            0o600i32,
        )
    };
    if fd < 0 {
        return Err("STAGING_FAILED");
    }
    let mut f = unsafe { File::from_raw_fd(fd) };
    let mut input = io::stdin().lock();
    let mut buf = vec![0u8; 65536];
    let mut hash = Sha256::new();
    let mut count = 0u64;
    let mut out = io::stdout().lock();
    loop {
        let mut header = [0; 4];
        input.read_exact(&mut header).map_err(|_| "CANCELLED")?;
        let size = u32::from_be_bytes(header);
        match size {
            u32::MAX => {
                f.set_len(0)
                    .and_then(|_| f.rewind())
                    .map_err(|_| "WRITE_FAILED")?;
                count = 0;
                hash = Sha256::new();
            }
            0 => {
                f.sync_all().map_err(|_| "SYNC_FAILED")?;
                dir(Path::new(&a[0]), &a[1])?;
            }
            _ => {
                if count + size as u64 > cap {
                    return Err("SIZE_LIMIT");
                }
                let mut left = size as usize;
                while left > 0 {
                    let n = left.min(buf.len());
                    input.read_exact(&mut buf[..n]).map_err(|_| "CANCELLED")?;
                    f.write_all(&buf[..n]).map_err(|e| {
                        if e.raw_os_error() == Some(libc::ENOSPC) {
                            "ENOSPC"
                        } else {
                            "WRITE_FAILED"
                        }
                    })?;
                    hash.update(&buf[..n]);
                    left -= n;
                    count += n as u64;
                }
            }
        }
        let sha = if size == 0 {
            format!("{:x}", hash.clone().finalize())
        } else {
            String::new()
        };
        writeln!(out, "{count} {sha}")
            .and_then(|_| out.flush())
            .map_err(|_| "CANCELLED")?;
    }
}

fn candidate(folder: &Path) -> R<Value> {
    let mut bytes = Vec::new();
    checked(&folder.join("pending.json"))?
        .take(131073)
        .read_to_end(&mut bytes)
        .map_err(|_| "READ_ERROR")?;
    if bytes.len() > 131072 {
        return Err("INVALID_TAKE");
    }
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| "INVALID_TAKE")?;
    let id = data["id"].as_str().ok_or("INVALID_TAKE")?;
    if !uuid(id) || data["schema"] != "tonfeld-take/1" {
        return Err("INVALID_TAKE");
    }
    let pid = data.get("pid").ok_or("INVALID_TAKE")?;
    if !pid.is_null() {
        let pid = i32::try_from(pid.as_i64().ok_or("INVALID_TAKE")?).map_err(|_| "INVALID_TAKE")?;
        if pid < 1
            || unsafe { libc::kill(pid, 0) } == 0
            || io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH)
        {
            return Err("ACTIVE");
        }
    }
    let dest = folder
        .parent()
        .ok_or("INVALID_TAKE")?
        .join(format!("record-{id}"));
    if !fs::symlink_metadata(dest).is_err_and(|e| e.kind() == io::ErrorKind::NotFound) {
        return Err("ALREADY_PUBLISHED");
    }
    let len = checked(&folder.join("capture.partial.webm"))?
        .metadata()
        .map_err(|_| "READ_ERROR")?
        .len();
    Ok(serde_json::json!({"dir":folder,"data":data,"bytes":len}))
}
pub(super) fn pending(root: &Path) -> R<()> {
    if root.canonicalize().ok().as_deref() != Some(root) {
        println!("[]");
        return Ok(());
    }
    let mut items = Vec::new();
    let mut ids = std::collections::HashSet::new();
    for entry in fs::read_dir(root).map_err(|_| "READ_ERROR")?.flatten() {
        let path = entry.path();
        if !entry.file_type().is_ok_and(|t| t.is_dir())
            || !entry.file_name().to_string_lossy().starts_with(".partial-")
        {
            continue;
        }
        if let Ok(row) = candidate(&path) {
            if !ids.insert(row["data"]["id"].clone()) {
                return Err("AMBIGUOUS_TAKE");
            }
            items.push(row);
        }
    }
    println!("{}", Value::Array(items));
    Ok(())
}
pub(super) fn flat(a: &[String]) -> R<()> {
    let root = Path::new(&a[0]);
    let parent = dir(root, &a[1])?;
    if !a[2].starts_with(".partial-") {
        return Err("INVALID_OUTPUT");
    }
    name(&a[2])?;
    let stage = root.join(&a[2]);
    let fd = dir(&stage, &a[3])?;
    let src = name(&a[4])?;
    let dest = name(&a[5])?;
    let path = stage.join(&a[4]);
    let mut file = checked(&path)?;
    let mut h = Sha256::new();
    io::copy(&mut file, &mut h).map_err(|_| "READ_ERROR")?;
    if format!("{:x}", h.finalize()) != a[6] {
        return Err("OUTPUT_CHANGED");
    }
    file.sync_all().map_err(|_| "SYNC_FAILED")?;
    dir(root, &a[1])?;
    dir(&stage, &a[3])?;
    if unsafe {
        libc::renameatx_np(
            fd.as_raw_fd(),
            src.as_ptr(),
            parent.as_raw_fd(),
            dest.as_ptr(),
            libc::RENAME_EXCL,
        )
    } != 0
    {
        return Err(
            if io::Error::last_os_error().kind() == io::ErrorKind::AlreadyExists {
                "EEXIST"
            } else {
                "COMMIT_FAILED"
            },
        );
    }
    parent.sync_all().map_err(|_| "COMMIT_UNCONFIRMED")?;
    dir(root, &a[1])?;
    Ok(())
}
