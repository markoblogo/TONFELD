use super::*;
use serde_json::json;
fn book(dir: &Path, name: &str, expected: &str) -> Option<serde_json::Value> {
    if !dir.is_absolute() || dir.canonicalize().ok()? != dir {
        return None;
    }
    let id = |m: fs::Metadata| format!("{}:{}", m.dev(), m.ino());
    let root = id(dir.metadata().ok()?);
    if !expected.is_empty() && expected != root {
        return None;
    }
    let valid = |n: &str| {
        !n.starts_with('.')
            && n.contains('.')
            && !n.contains('/')
            && matches!(
                n.rsplit('.')
                    .next()
                    .unwrap_or("")
                    .to_ascii_lowercase()
                    .as_str(),
                "md" | "markdown" | "jsx" | "sh" | "toml" | "sql" | "swift" | "rb" | "ini" | "yml" | "c" | "yaml" | "go" | "tsx" | "json" | "py" | "rs" | "js" | "css" | "txt" | "ts"
            )
    };
    if name.is_empty() {
        let files: Vec<_> = fs::read_dir(dir)
            .ok()?
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| valid(n))
            .take(5000)
            .collect();
        return Some(json!({"files":files,"id":root}));
    }
    if !valid(name) {
        return None;
    }
    let path = dir.join(name);
    let mut f = OpenOptions::new()
        .read(true)
        .custom_flags(0x100 | 4)
        .open(&path)
        .ok()?;
    let m = f.metadata().ok()?;
    let key = place_key(&path, &m)?;
    if !m.is_file() || m.len() > 8388608 {
        return None;
    }
    let mut bytes = Vec::new();
    (&mut f).take(8388609).read_to_end(&mut bytes).ok()?;
    if bytes.len() != m.len() as usize
        || id(dir.metadata().ok()?) != root
        || place_key(&path, &f.metadata().ok()?)? != key
    {
        return None;
    }
    use sha2::{Digest,Sha256};
    let version = format!("{:x}", Sha256::digest(&bytes));
    let meta = dir.metadata().ok()?;
    if id(meta.clone()) != root { return None; }
    let birth = meta.created().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos();
    let folder = format!("{}/{}/{}",meta.dev(),meta.ino(),birth);
    let legacy = file_key(&folder,name);
    let text = match std::str::from_utf8(&bytes) {
        Ok(t) => t.trim_start_matches('\u{feff}').to_owned(),
        Err(_) => {
            let (decoded,errors)=encoding_rs::WINDOWS_1251.decode_without_bom_handling(&bytes);
            if errors || !decoded.split(|c:char| !matches!(c,'А'..='я'|'Ё'|'ё'|'І'|'і'|'Ї'|'ї'|'Є'|'є'|'Ґ'|'ґ')).any(|w|w.chars().count()>=3){return None}
            decoded.into_owned()
        }
    };
    if text.chars().any(|c|matches!(c,'\x00'..='\x08'|'\x0e'..='\x1f')){return None}
    if text.trim().is_empty() || text.contains('\0') {
        return None;
    }
    Some(json!({"id":root,"key":key,"text":text,"legacy":legacy,"version":version}))
}
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_book(
    folder: *const c_char,
    file: *const c_char,
    expected: *const c_char,
) -> *mut c_char {
    let get = |p| unsafe { CStr::from_ptr(p) }.to_str().unwrap_or("");
    book(Path::new(get(folder)), get(file), get(expected))
        .and_then(|v| CString::new(v.to_string()).ok())
        .map_or(ptr::null_mut(), CString::into_raw)
}
