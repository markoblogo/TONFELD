//! Read-only projections of snapshots already accepted by the owning JS store.
//! Do not return paths, titles, note text or credentials across the CLI boundary.
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

fn identity(v: &Value) -> Option<String> {
    let path = v.as_str()?;
    if !path.starts_with('/') || path.contains('\0') {
        return None;
    }
    Some(format!("{:x}", Sha256::digest(path.as_bytes())))
}

pub fn library(v: &Value) -> Option<Value> {
    let roots = v["roots"].as_array()?;
    let entries = v["entries"].as_object()?;
    if v["schema"] != 1 || roots.len() > 20 || entries.len() > 10000 {
        return None;
    }
    let mut ids = BTreeSet::new();
    for root in roots {
        let id = identity(&root["path"])?;
        if root["id"] != id || !ids.insert(id) {
            return None;
        }
    }
    let mut tracks = BTreeSet::new();
    for (id, e) in entries {
        let path = e["filePath"].as_str()?;
        if identity(&e["filePath"])? != *id
            || std::path::Path::new(path)
                .components()
                .any(|c| c == std::path::Component::ParentDir)
            || !roots.iter().any(|r| {
                r["path"]
                    .as_str()
                    .is_some_and(|p| path != p && std::path::Path::new(path).starts_with(p))
            })
        {
            return None;
        }
        tracks.insert(id);
    }
    Some(json!({"roots":ids,"tracks":tracks}))
}
pub fn studio(v: &Value) -> Option<Value> {
    let sessions = v["sessions"].as_array()?;
    let active = v["activeId"].as_str()?;
    if v["schema"] != "tonfeld-studio/1"
        || sessions.len() > 50
        || v["generation"].as_u64()? > super::MAX_SAFE
    {
        return None;
    }
    let mut seen = BTreeSet::new();
    let mut result = Vec::new();
    for s in sessions {
        let id = s["id"].as_str()?;
        let notes = s["notes"].as_array()?;
        if id.len() != 36
            || !id.bytes().all(|b| matches!(b,b'0'..=b'9'|b'a'..=b'f'|b'-'))
            || !seen.insert(id)
            || notes.len() > 500
            || s["revision"].as_u64()? > super::MAX_SAFE
        {
            return None;
        }
        result.push(json!({"id":id,"revision":s["revision"],"versions":s["versions"].as_array()?.len(),
            "frame":s["position"]["frameIndex"],"notes":notes.iter().map(|n|&n["id"]).collect::<Vec<_>>(),
            "side":s["comparison"]["activeSide"],"job":s["job"]["phase"]}));
    }
    if !seen.contains(active) {
        return None;
    }
    Some(json!({"active":active,"generation":v["generation"],"sessions":result}))
}
