// Timeline units are stereo frames at 48 kHz. All ranges are half open.
use serde_json::{Value, json};
use std::io::{self, Read};
fn plan(v: &Value) -> Option<Value> {
    let clips = v["clips"].as_array()?;
    if !(1..=16).contains(&clips.len()) {
        return None;
    }
    let mut filters = Vec::new();
    let mut labels = String::new();
    let mut end = 0;
    for (i, c) in clips.iter().enumerate() {
        let a = c["start"].as_u64()?;
        let b = c["end"].as_u64()?;
        let at = c["at"].as_u64()?;
        let gain = c["gain"].as_f64()?;
        if b <= a || b > 48000 * 3600 || at > 48000 * 3600 || !(0.0..=2.0).contains(&gain) {
            return None;
        }
        end = end.max(at + b - a);
        filters.push(format!("[{i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start_sample={a}:end_sample={b},asetpts=N/SR/TB,volume={gain},adelay={at}S:all=1[c{i}]"));
        labels.push_str(&format!("[c{i}]"));
    }
    if end > 48000 * 3600 {
        return None;
    }
    let markers = v["markers"].as_array()?;
    if markers.len() > 256 || markers.iter().any(|m| m.as_u64().is_none_or(|x| x >= end)) {
        return None;
    }
    filters.push(format!(
        "{labels}amix=inputs={}:normalize=0:duration=longest[out]",
        clips.len()
    ));
    Some(json!({"frames":end,"markers":markers,"graph":filters.join(";")}))
}
fn peaks(mut input: impl Read, size: usize) -> io::Result<Value> {
    let mut out = vec![];
    let mut buf = vec![0; 4 * size];
    let mut frames = 0;
    loop {
        let mut filled = 0;
        while filled < buf.len() {
            let n = input.read(&mut buf[filled..])?;
            if n == 0 {
                break;
            }
            filled += n;
        }
        if filled == 0 {
            break;
        }
        if filled % 4 != 0 || out.len() >= 200000 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let mut pair = [i16::MAX, i16::MIN];
        for bytes in buf[..filled].chunks_exact(2) {
            let x = i16::from_le_bytes([bytes[0], bytes[1]]);
            pair = [pair[0].min(x), pair[1].max(x)];
        }
        out.push(pair);
        frames += filled / 4;
    }
    Ok(json!({"frames":frames,"stride":size,"peaks":out}))
}
fn main() -> io::Result<()> {
    let input = io::stdin().lock();
    let result = match std::env::args().nth(1).as_deref() {
        Some("plan") => {
            plan(&serde_json::from_reader(input.take(65536))?).ok_or(io::ErrorKind::InvalidInput)?
        }
        _ => peaks(input, 1024)?,
    };
    serde_json::to_writer(io::stdout(), &result)?;
    Ok(())
}
#[test]
fn partial_bucket() {
    assert_eq!(
        peaks(&[0, 128, 255, 127, 1, 0, 2, 0, 3, 0, 4, 0][..], 2).unwrap()["peaks"],
        json!([[-32768, 32767], [3, 4]])
    );
    assert!(peaks(&[0, 1][..], 2).is_err());
}
#[test]
fn bounds() {
    let mut p = json!({"clips":[{"at":5,"start":1,"end":10,"gain":1}],"markers":[13]});
    assert_eq!(plan(&p).unwrap()["frames"], 14);
    p["markers"] = json!([14]);
    assert!(plan(&p).is_none());
    p["markers"] = json!([]);
    p["clips"][0]["end"] = json!(1);
    assert!(plan(&p).is_none());
}
