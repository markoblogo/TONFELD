//! Pure compatibility layer for TONFELD 0.41.16.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

pub const MAX_PROFILE: usize = 4 * 1024 * 1024;
const MAX_SAFE: u64 = (1 << 53) - 1;

#[derive(Default, Deserialize, Serialize)]
struct Entry {
    position: u64,
    marks: Vec<u64>,
}
#[derive(Deserialize, Serialize)]
pub struct Profile {
    version: u32,
    resume: bool,
    files: BTreeMap<String, Entry>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Place {
    pub seek_ms: Option<u64>,
    pub marks: Vec<u64>,
}

/// Keep the exact JS stat signature. Reformatting mtimeMs would change the key.
pub fn file_key(path: &str, signature: &str) -> String {
    let mut hash = Sha256::new();
    hash.update(path.as_bytes());
    hash.update([0]);
    hash.update(signature.as_bytes());
    format!("{:x}", hash.finalize())
}
pub fn lookup(
    bytes: &[u8],
    path: &str,
    signature: &str,
    duration_ms: u64,
    gif: bool,
) -> Result<Place, &'static str> {
    if bytes.len() > MAX_PROFILE {
        return Err("PROFILE_LIMIT");
    }
    if path.is_empty() || signature.is_empty() || path.contains('\0') || duration_ms > MAX_SAFE {
        return Err("INVALID_SOURCE");
    }
    let mut p = Profile::parse(bytes)?;
    let entry = p
        .files
        .remove(&file_key(path, signature))
        .unwrap_or_default();
    let pos = entry.position;
    let resume = p.resume && !gif && pos >= 3000 && pos + 2000 < duration_ms;
    Ok(Place {
        seek_ms: resume.then_some(pos),
        marks: entry.marks,
    })
}

impl Profile {
    pub fn parse(bytes: &[u8]) -> Result<Self, &'static str> {
        if bytes.len() > MAX_PROFILE {
            return Err("PROFILE_LIMIT");
        }
        let p: Profile = serde_json::from_slice(bytes).map_err(|_| "INVALID_PROFILE")?;
        if p.version != 1
            || p.files.len() > 1000
            || p.files.iter().any(|(k, v)| {
                k.len() != 64
                    || !k
                        .bytes()
                        .all(|c| c.is_ascii_digit() || matches!(c, b'a'..=b'f'))
                    || v.position > MAX_SAFE
                    || v.marks.len() > 128
                    || v.marks.iter().any(|&x| x > MAX_SAFE)
            })
        {
            return Err("INVALID_PROFILE");
        }
        Ok(p)
    }
    pub fn empty() -> Self {
        Self {
            version: 1,
            resume: true,
            files: BTreeMap::new(),
        }
    }
    pub fn enabled(&self) -> bool {
        self.resume
    }
    pub fn toggle(&mut self) {
        self.resume = !self.resume
    }
    pub fn marks(&self, key: &str) -> &[u64] {
        self.files
            .get(key)
            .map(|e| e.marks.as_slice())
            .unwrap_or_default()
    }
    pub fn resume_at(&self, key: &str, d: u64, gif: bool) -> u64 {
        let t = self.files.get(key).map(|e| e.position).unwrap_or_default();
        if self.resume && !gif && t >= 3000 && t + 2000 < d {
            t
        } else {
            0
        }
    }
    pub fn update(&mut self, key: &str, ms: u64, op: u8) -> Result<bool, &'static str> {
        if ms > MAX_SAFE
            || key.len() != 64
            || !key
                .bytes()
                .all(|c| c.is_ascii_digit() || matches!(c, b'a'..=b'f'))
            || op > 2
        {
            return Err("INVALID");
        }
        if op == 0 && (!self.resume || self.files.get(key).map_or(0, |v| v.position) == ms) {
            return Ok(false);
        }
        if op == 2 && !self.marks(key).contains(&ms) {
            return Ok(false);
        }
        if !self.files.contains_key(key) && self.files.len() >= 1000 {
            let k = self
                .files
                .iter()
                .find(|(_, v)| v.marks.is_empty())
                .ok_or("FULL")?
                .0
                .clone();
            self.files.remove(&k);
        }
        let e = self.files.entry(key.into()).or_default();
        match op {
            0 => e.position = ms,
            1 => {
                if e.marks.contains(&ms) {
                    return Ok(false);
                }
                if e.marks.len() >= 128 {
                    return Err("FULL");
                }
                e.marks.push(ms);
                e.marks.sort_unstable();
            }
            _ => e.marks.retain(|v| *v != ms),
        }
        if e.position == 0 && e.marks.is_empty() {
            self.files.remove(key);
        }
        Ok(true)
    }
}

pub struct Reading<'a> {
    text: &'a str,
    starts: Vec<(usize, usize)>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Group<'a> {
    pub count: usize,
    pub index: usize,
    pub previous: usize,
    pub start: usize,
    pub end: usize,
    pub text: &'a str,
    pub delay_ms: f64,
}
impl<'a> Reading<'a> {
    pub fn new(text: &'a str) -> Self {
        let mut starts = Vec::new();
        let mut offset = 0;
        let mut gap = true;
        for (i, c) in text.char_indices() {
            // ECMAScript whitespace includes BOM but excludes NEXT LINE.
            let space = c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}');
            if !space && gap {
                starts.push((i, offset))
            }
            offset += c.len_utf16();
            gap = space;
        }
        starts.push((text.len(), offset));
        Self { text, starts }
    }
    pub fn group(&self, offset: usize, mode: u8, wpm: u32) -> Result<Group<'a>, &'static str> {
        if mode > 2 || wpm == 0 {
            return Err("INVALID_READING");
        }
        let count = self.starts.len() - 1;
        let i = self.starts[..count]
            .partition_point(|s| s.1 <= offset)
            .saturating_sub(1);
        let at = |n: usize| self.starts[n].1;
        let slice = |a: usize, b: usize| &self.text[self.starts[a].0..self.starts[b].0];
        let mut j = (i + 1).min(count);
        let mut prev = i.saturating_sub(1);
        if mode == 2 {
            while j < count
                && j - i < 10
                && at(j + 1) - at(i) <= 68
                && !slice(j - 1, j).contains(['\r', '\n'])
            {
                j += 1
            }
            while prev > 0
                && i - prev < 10
                && at(i) - at(prev - 1) <= 68
                && !slice(prev - 1, prev).contains(['\r', '\n'])
            {
                prev -= 1
            }
        } else {
            j = (i + 1 + mode as usize).min(count);
            prev = i.saturating_sub(1 + mode as usize)
        }
        Ok(Group {
            count,
            index: i,
            previous: prev,
            start: at(i),
            end: at(j),
            text: slice(i, j),
            delay_ms: 60000. * (j - i) as f64 / f64::from(wpm),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_profile_limits() {
        let key = file_key("/music", "v");
        for (marks, position) in [(vec![0; 129], 0), (vec![], MAX_SAFE + 1)] {
            let bytes=serde_json::to_vec(&serde_json::json!({"version":1,"resume":true,"files":{&key:{"marks":marks,"position":position}}})).unwrap();
            assert_eq!(
                lookup(&bytes, "/music", "v", 8000, false),
                Err("INVALID_PROFILE")
            );
        }
        assert_eq!(
            lookup(&vec![0; MAX_PROFILE + 1], "a", "b", 0, false),
            Err("PROFILE_LIMIT")
        );
    }
    #[test]
    fn unicode_and_breaks() {
        let r = Reading::new("🎶 Привіт\r\nÀ bientôt");
        let a = r.group(1, 2, 240).unwrap();
        assert_eq!((a.text, a.end), ("🎶 Привіт\r\n", 11));
        assert_eq!(r.group(a.end, 2, 240).unwrap().text, "À bientôt");
        assert!(r.group(0, 0, 0).is_err());
        assert!(r.group(0, 3, 200).is_err());
    }
}

pub mod snapshot;

#[cfg(test)]
mod places_tests {
    use super::*;
    #[test]
    fn boundaries_and_toggle() {
        let k = file_key("/media", "v1");
        let mut p = Profile::empty();
        for (t, want) in [(2999, 0), (3000, 3000), (9999, 9999), (10000, 0)] {
            p.update(&k, t, 0).unwrap();
            assert_eq!(p.resume_at(&k, 12000, false), want);
            assert_eq!(p.resume_at(&k, 12000, true), 0);
        }
        p.update(&k, 4200, 0).unwrap();
        p.toggle();
        assert_eq!(p.resume_at(&k, 12000, false), 0);
        assert!(!p.update(&k, 5000, 0).unwrap());
        p.toggle();
        assert_eq!(p.resume_at(&k, 12000, false), 4200);
    }
    #[test]
    fn ordered_bounded_and_roundtrip() {
        let k = file_key("/media", "v1");
        let mut p = Profile::empty();
        for i in (0..128).rev() {
            assert!(p.update(&k, i, 1).unwrap());
        }
        assert!(!p.update(&k, 10, 1).unwrap());
        assert!(p.update(&k, 128, 1).is_err());
        assert!(p.update(&k, 20, 2).unwrap());
        let bytes = serde_json::to_vec(&p).unwrap();
        let data = lookup(&bytes, "/media", "v1", 15000, false).unwrap();
        assert_eq!(data.marks, (0..128).filter(|x| *x != 20).collect::<Vec<_>>());
        assert!(lookup(&bytes, "/media", "v2", 15000, false).unwrap().marks.is_empty());
    }
}
pub mod selection;
