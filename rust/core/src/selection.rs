use serde_json::Value;
use sha2::{Digest, Sha256};

// FW orders object names by UTF-16 code units, not Unicode scalar values.
fn encode(v: &Value, out: &mut String) -> Result<(), &'static str> {
    match v {
        Value::Object(m) => {
            let mut keys: Vec<_> = m.keys().collect();
            keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            out.push('{');
            for (i, key) in keys.into_iter().enumerate() {
                if i > 0 {
                    out.push(',')
                }
                out.push_str(&serde_json::to_string(key).unwrap());
                out.push(':');
                encode(&m[key], out)?;
            }
            out.push('}');
        }
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',')
                }
                encode(x, out)?;
            }
            out.push(']');
        }
        Value::Number(n) => {
            let x = n.as_f64().ok_or("INVALID_NUMBER")?;
            if x.fract() != 0.0 || x.abs() > super::MAX_SAFE as f64 {
                return Err("NON_INTEGER_IDENTITY");
            }
            out.push_str(&(x as i64).to_string());
        }
        _ => out.push_str(&v.to_string()),
    }
    Ok(())
}
pub fn hash(v: &Value) -> Result<String, &'static str> {
    let mut out = String::new();
    encode(v, &mut out)?;
    Ok(format!("sha256:{:x}", Sha256::digest(out.as_bytes())))
}
