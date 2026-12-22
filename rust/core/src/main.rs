use serde::Deserialize;
use std::io::{self, Read};
use tonfeld_core::{MAX_PROFILE, Reading, lookup};
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Library,
    Studio,
    Identity { value: serde_json::Value },
    Place {
        path: String,
        signature: String,
        duration_ms: u64,
        gif: bool,
    },
    Read {
        text: String,
        offset: usize,
        mode: u8,
        wpm: u32,
    },
}
fn read_bounded<R: Read>(r: R, limit: usize) -> Result<Vec<u8>, &'static str> {
    let mut data = Vec::new();
    r.take(limit as u64 + 1)
        .read_to_end(&mut data)
        .map_err(|_| "READ_ERROR")?;
    if data.len() > limit {
        return Err("INPUT_LIMIT");
    }
    Ok(data)
}
fn run() -> Result<String, &'static str> {
    let input = read_bounded(io::stdin().lock(), 16 * 1024 * 1024)?;
    let mut args = std::env::args_os().skip(1);
    match serde_json::from_slice(&input).map_err(|_| "INVALID_REQUEST")? {
        Request::Identity { value } => serde_json::to_string(&serde_json::json!({"id":tonfeld_core::selection::hash(&value)?})),
        op @ (Request::Library | Request::Studio) => {
            let path = args.next().ok_or("PROFILE_REQUIRED")?;
            if args.next().is_some() {
                return Err("INVALID_ARGUMENTS");
            }
            let file = std::fs::File::open(path).map_err(|_| "PROFILE_UNAVAILABLE")?;
            if !file.metadata().is_ok_and(|m| m.is_file()) {
                return Err("INVALID_PROFILE");
            }
            let data = read_bounded(file, 16 * 1024 * 1024)?;
            let v = serde_json::from_slice(&data).map_err(|_| "INVALID_PROFILE")?;
            let project = if matches!(op, Request::Library) {
                tonfeld_core::snapshot::library
            } else {
                tonfeld_core::snapshot::studio
            };
            serde_json::to_string(&project(&v).ok_or("INVALID_PROFILE")?)
        }
        Request::Place {
            path,
            signature,
            duration_ms,
            gif,
        } => {
            let name = args.next().ok_or("PROFILE_REQUIRED")?;
            if args.next().is_some() {
                return Err("INVALID_ARGUMENTS");
            }
            let profile = std::fs::File::open(name).map_err(|_| "PROFILE_UNAVAILABLE")?;
            if !profile.metadata().is_ok_and(|m| m.is_file()) {
                return Err("INVALID_PROFILE");
            }
            let bytes = read_bounded(profile, MAX_PROFILE)?;
            serde_json::to_string(&lookup(&bytes, &path, &signature, duration_ms, gif)?)
        }
        Request::Read {
            text,
            offset,
            mode,
            wpm,
        } => {
            if args.next().is_some() {
                return Err("INVALID_ARGUMENTS");
            }
            serde_json::to_string(&Reading::new(&text).group(offset, mode, wpm)?)
        }
    }
    .map_err(|_| "OUTPUT_ERROR")
}
fn main() {
    match run() {
        Ok(json) => println!("{json}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1)
        }
    }
}
