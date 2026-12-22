use serde_json::{Value as V, json};
use std::ffi::{CString, c_char};
type R<T> = Result<T, &'static str>;
const BAD: &str = "AB_INVALID_MAPPING";
fn num(v: &V) -> R<f64> {
    v.as_f64().filter(|x| x.is_finite()).ok_or(BAD)
}
fn inside(s: &V, t: f64) -> R<bool> {
    Ok(t >= num(&s["startSec"])? - 1e-8 && t < num(&s["summary"]["duration"])? - 1e-8)
}
fn mapping(q: &V) -> R<V> {
    let m = &q["input"];
    let s = &q["sources"];
    let mode = m["mode"].as_str().ok_or(BAD)?;
    if !matches!(mode, "segments" | "same-edit" | "unconfirmed") {
        return Err(BAD);
    }
    let off = if m["offsetSec"].is_null() {
        0.
    } else {
        num(&m["offsetSec"])?
    };
    if off.abs() > 7200. {
        return Err(BAD);
    }
    let mut rows = Vec::new();
    if mode == "segments" {
        let list = m["segments"].as_array().ok_or(BAD)?;
        if list.len() > 50 {
            return Err(BAD);
        }
        for x in list {
            let (a, e, b) = (num(&x["aStart"])?, num(&x["aEnd"])?, num(&x["bStart"])?);
            if e <= a
                || !inside(&s["A"], a)?
                || e > num(&s["A"]["summary"]["duration"])? + 1e-8
                || !inside(&s["B"], b)?
                || b + e - a > num(&s["B"]["summary"]["duration"])? + 1e-8
            {
                return Err(BAD);
            }
            rows.push((a, e, b));
        }
        rows.sort_by(|x, y| x.0.total_cmp(&y.0));
        for (i, &(a, e, b)) in rows.iter().enumerate() {
            for &(x, y, z) in &rows[i + 1..] {
                if x < e || (b < z + y - x && z < b + e - a) {
                    return Err("AB_AMBIGUOUS_MAPPING");
                }
            }
        }
    }
    Ok(
        json!({"mode":mode,"offsetSec":off,"segments":rows.into_iter().map(|(a,e,b)|json!({"aStart":a,"aEnd":e,"bStart":b})).collect::<Vec<_>>()}),
    )
}
fn mapped(q: &V) -> R<V> {
    let (Some(side @ ("A" | "B")), Some(t)) = (q["side"].as_str(), q["time"].as_f64()) else {
        return Ok(json!({"status":"unmapped"}));
    };
    let m = &q["mapping"];
    let s = &q["sources"];
    if m.is_null() || m["mode"] == "unconfirmed" {
        return Ok(json!({"status":"unconfirmed"}));
    }
    let mut offset = m["offsetSec"].as_f64();
    if m["mode"] == "segments" {
        offset = None;
        for x in m["segments"].as_array().ok_or(BAD)? {
            let (a, e, b) = (num(&x["aStart"])?, num(&x["aEnd"])?, num(&x["bStart"])?);
            if if side == "A" {
                t >= a && t < e
            } else {
                t >= b && t < b + e - a
            } {
                offset = Some(b - a);
                break;
            }
        }
    }
    let Some(d) = offset else {
        return Ok(json!({"status":"unmapped"}));
    };
    let (a, b) = if side == "A" { (t, t + d) } else { (t - d, t) };
    let status = if inside(&s["A"], a)? && inside(&s["B"], b)? {
        "mapped"
    } else {
        "out-of-range"
    };
    Ok(json!({"status":status,"aTime":a,"bTime":b}))
}
fn text<'a>(v: &'a V, max: usize, err: &'static str) -> R<&'a str> {
    let t = v.as_str().ok_or(err)?;
    let clean = t.trim_matches(|c: char| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'));
    if clean.is_empty() || t.encode_utf16().count() > max {
        return Err(err);
    }
    Ok(clean)
}
fn next(n: &V) -> R<u64> {
    Ok(n.as_u64()
        .filter(|n| *n < 9007199254740991)
        .ok_or("SESSION_CONFLICT")?
        + 1)
}
fn apply(q: &V) -> R<V> {
    let op = q["op"].as_str().ok_or("INVALID_ACTION")?;
    let arg = &q["arg"];
    match op {
        #[cfg(feature="tonfeld-jobs")]
        "rangePlan"|"inspectPlan"|"recover"|"cancel"|"compat"=>tonfeld_jobs::apply(q),
        "mapping" => mapping(q),
        "map" => mapped(q),
        "bump" => {
            Ok(json!({"generation":next(&q["generation"])?,"revision":next(&q["revision"])?}))
        }
        "title" => Ok(json!(text(arg, 120, "INVALID_SESSION")?)),
        "create" | "select" => {
            let ids = q["ids"].as_array().ok_or("INVALID_SESSION")?;
            let id = q["id"].as_str().ok_or("INVALID_SESSION")?;
            if q["generation"] != q["expected"] {
                return Err("SESSION_CONFLICT");
            }
            let mut delta = json!({"activeId":id,"generation":next(&q["generation"])?});
            if op == "create" {
                if ids.len() >= 50 || ids.iter().any(|x| x == id) {
                    return Err("INVALID_SESSION");
                }
                delta["session"] = json!({"id":id,"title":text(arg,120,"INVALID_SESSION")?,"revision":0,"root":q["root"],"scope":"folder","source":null,"versions":[],"position":null,"range":null,"notes":[],"binding":null,"job":null,"updatedAt":q["now"]});
            } else if !ids.iter().any(|x| x == id) {
                return Err("UNKNOWN_SESSION");
            }
            Ok(delta)
        }
        "versions" => {
            let ids = q["ids"].as_array().ok_or("INVALID_VERSION")?;
            let mut keep: Vec<_> = (0..ids.len()).collect();
            for (i, id) in q["add"]
                .as_array()
                .ok_or("INVALID_VERSION")?
                .iter()
                .enumerate()
            {
                if !id.is_string() {
                    return Err("INVALID_VERSION");
                }
                if !ids.contains(id) && !q["add"].as_array().unwrap()[..i].contains(id) {
                    keep.push(ids.len() + i)
                }
            }
            if q["trim"] == true && keep.len() > 100 {
                keep.drain(..keep.len() - 100);
            }
            Ok(json!(keep))
        }
        "add" | "edit" => {
            let mut n = q["note"].clone();
            if op == "add" {
                if q["count"].as_u64().ok_or("INVALID_NOTE")? >= 500 {
                    return Err("NOTE_LIMIT");
                }
                if n["materialRevision"] != q["revision"] {
                    return Err("SOURCE_CHANGED");
                }
                n["history"] = json!([]);
                n["status"] = json!("open");
            } else {
                if n["id"] != arg["id"] || !n["id"].is_string() {
                    return Err("UNKNOWN_NOTE");
                }
                let old = json!({"text":n["text"],"category":n["category"],"status":n["status"],"recordedAt":q["now"]});
                let h = n["history"].as_array_mut().ok_or("INVALID_NOTE")?;
                h.push(old);
                if h.len() > 50 {
                    h.drain(..h.len() - 50);
                }
                for k in ["text", "category", "status"] {
                    if let Some(v) = arg.get(k) {
                        n[k] = v.clone()
                    }
                }
                n["modifiedAt"] = q["now"].clone();
            }
            if op == "add" || arg.get("text").is_some() {
                n["text"] = json!(text(&n["text"], 4096, "INVALID_NOTE")?)
            }
            if !matches!(
                n["category"].as_str(),
                Some("general" | "picture" | "motion" | "audio" | "timing")
            ) || !matches!(n["status"].as_str(), Some("open" | "resolved" | "archived"))
            {
                return Err("INVALID_NOTE");
            }
            Ok(n)
        }
        "verify" => {
            let err = "AB_INVALID_VERIFICATION";
            if q["count"].as_u64().ok_or(err)? >= 100 {
                return Err("AB_VERIFICATION_LIMIT");
            }
            if q["active"] != "B"
                || arg["noteId"] != q["selected"]
                || arg["mappingId"] != q["mappingId"]
                || arg["noteSnapshot"]["materialRevision"] != q["revision"]
                || arg["noteSnapshot"]["id"] != q["selected"]
            {
                return Err("AB_NOTE_NOT_SELECTED");
            }
            if !matches!(
                arg["result"].as_str(),
                Some("fixed" | "not-fixed" | "unclear")
            ) {
                return Err(err);
            }
            text(&arg["actor"], 120, err)?;
            text(&arg["comment"], 4096, err)?;
            Ok(json!(true))
        }
        "mapNote" => {
            let mut query = q.clone();
            let start = num(&arg["startSec"])?;
            let end = if arg["endSec"].is_null() {
                start
            } else {
                num(&arg["endSec"])?
            };
            query["side"] = json!("A");
            query["time"] = json!(start);
            let a = mapped(&query)?;
            query["time"] = json!(if end > start { end - 1e-8 } else { start });
            let b = mapped(&query)?;
            if a["status"] != "mapped"
                || b["status"] != "mapped"
                || (num(&a["bTime"])? - num(&a["aTime"])? - (num(&b["bTime"])? - num(&b["aTime"])?))
                    .abs()
                    > 1e-6
            {
                return Err("AB_UNMAPPED");
            }
            if q["mapping"]["mode"] == "segments" {
                let mut covered = false;
                for row in q["mapping"]["segments"].as_array().ok_or(BAD)? {
                    if start >= num(&row["aStart"])? && end <= num(&row["aEnd"])? + 1e-8 {
                        covered = true;
                        break;
                    }
                }
                if !covered {
                    return Err("AB_UNMAPPED");
                }
            }
            Ok(a)
        }
        "side" => {
            let side = arg
                .as_str()
                .filter(|x| matches!(*x, "A" | "B"))
                .ok_or("AB_PAIR_REQUIRED")?;
            let source = &q["sources"][side];
            if !source["revision"].is_string() || source["pin"]["sha256"] != source["revision"] {
                return Err("AB_SOURCE_UNAVAILABLE");
            }
            Ok(
                json!({"activeSide":side,"range":null,"scope":"file","binding":{"project":q["project"],"subject":source["pin"]["subject"],"importedRevision":source["revision"]}}),
            )
        }
        _ => Err("INVALID_ACTION"),
    }
}
/// # Safety
/// Caller provides a valid span for the duration of this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_review(ptr: *const u8, len: usize) -> *mut c_char {
    std::panic::catch_unwind(|| {
        if ptr.is_null() || len > 16 * 1024 * 1024 {
            return std::ptr::null_mut();
        }
        let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
        let answer = match serde_json::from_slice(bytes)
            .map_err(|_| "INVALID_JSON")
            .and_then(|v| apply(&v))
        {
            Ok(value) => json!({"value":value}),
            Err(code) => json!({"error":code}),
        };
        CString::new(answer.to_string()).unwrap().into_raw()
    })
    .unwrap_or(std::ptr::null_mut())
}
/// # Safety
/// Caller returns exactly one live result allocated by tf_review.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_review_free(ptr: *mut c_char) {
    if !ptr.is_null() {
        drop(unsafe { CString::from_raw(ptr) })
    }
}
