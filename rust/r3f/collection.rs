use super::*;
use serde_json::{Value, json};
use std::collections::BTreeSet;
pub(super) static EXPECTED: Mutex<Option<String>> = Mutex::new(None);

fn stamp(m: &fs::Metadata) -> f64 {
    m.mtime() as f64 * 1000. + m.mtime_nsec() as f64 / 1e6
}
fn signature(m: &fs::Metadata) -> String {
    format!(
        "{}:{}:{}:{}",
        m.dev(),
        m.ino() as f64,
        m.size() as f64,
        stamp(m)
    )
}
fn file_id(path: &str, sig: &str) -> String {
    file_key(&format!("file\0{path}"), sig)
}
pub(super) fn matches(p: &Path, m: &fs::Metadata, expected: &str) -> bool {
    let Ok(real) = p.canonicalize() else {
        return false;
    };
    if real != p {
        return false;
    }
    if let Some(sig) = expected.strip_prefix("file:") {
        return sig == signature(m);
    }
    if let Some((size, t)) = expected.split_once(':') {
        return size.parse::<u64>() == Ok(m.size())
            && t.parse::<f64>().is_ok_and(|v| (v - stamp(m)).abs() < 0.001);
    }
    false
}
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_expect(s: *const c_char) {
    *EXPECTED.lock().unwrap() = Some(unsafe { CStr::from_ptr(s) }.to_string_lossy().into_owned());
}
fn valid_id(id: &str, len: usize) -> bool {
    id.len() == len
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
}
fn ids(v: &Value) -> Option<usize> {
    let a = v.as_array()?;
    (a.len() <= 10000
        && a.iter()
            .all(|k| k.as_str().is_some_and(|s| valid_id(s, 64))))
    .then_some(a.len())
}
fn valid(v: &Value) -> Option<()> {
    if v["schema"] != 1 {
        return None;
    }
    if !v["queue"].is_null() {
        ids(&v["queue"])?;
    }
    for k in ["media", "favorites", "recent"] {
        if !v[k].is_null() {
            ids(&v[k])?;
        }
    }
    let lists = v["playlists"].as_array()?;
    let mut seen = BTreeSet::new();
    let mut count = 0;
    if lists.len() > 100 {
        return None;
    }
    for p in lists {
        let k = p["id"].as_str()?;
        let name = p["name"].as_str()?;
        if !valid_id(k, 32)
            || !seen.insert(k)
            || name.trim().is_empty()
            || name.encode_utf16().count() > 80
        {
            return None;
        }
        count += ids(&p["ids"])?;
    }
    if count > 20000 {
        return None;
    }
    if !v["files"].is_null() {
        for (id, row) in v["files"].as_object()? {
            let path = row["filePath"].as_str()?;
            if !path.starts_with('/')
                || path.contains('\0')
                || file_id(path, row["signature"].as_str()?) != *id
            {
                return None;
            }
        }
    }
    if !v["labels"].is_null() {
        for (_, row) in v["labels"].as_object()? {
            row.as_object()?;
            for f in ["title", "artist", "album"] {
                if !row[f].is_null() {
                    row[f].as_str()?;
                }
            }
        }
    }
    Some(())
}
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_validate(bytes: *const u8, len: usize, library: bool) -> bool {
    if len > if library { 16 << 20 } else { 4 << 20 } || bytes.is_null() {
        return false;
    }
    let Ok(v) = serde_json::from_slice::<Value>(unsafe { std::slice::from_raw_parts(bytes, len) })
    else {
        return false;
    };
    if library {
        tonfeld_core::snapshot::library(&v).is_some()
            && v["entries"].as_object().is_some_and(|entries| {
                entries.values().all(|row| {
                    row["size"].is_u64()
                        && row["mtimeMs"].is_number()
                        && ["title", "artist", "album"]
                            .iter()
                            .all(|f| row[*f].is_null() || row[*f].is_string())
                })
            })
    } else {
        valid(&v).is_some()
    }
}
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_inspect(path: *const c_char) -> *mut c_char {
    let path = Path::new(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(path) }.to_bytes(),
    ));
    let Ok(p) = path.canonicalize() else {
        return ptr::null_mut();
    };
    let Ok(m) = p.metadata() else {
        return ptr::null_mut();
    };
    let Some(s) = p.to_str() else {
        return ptr::null_mut();
    };
    if !m.is_file() {
        return ptr::null_mut();
    }
    let sig = signature(&m);
    CString::new(json!({"filePath":s,"signature":sig,"id":file_id(s,&sig),"size":m.size(),"mtimeMs":stamp(&m)}).to_string()).unwrap().into_raw()
}
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_free(s: *mut c_char) {
    unsafe { drop(CString::from_raw(s)) }
}
