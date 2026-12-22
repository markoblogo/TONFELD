use super::*;
use std::process::{Command, Stdio};

fn matches_source(path: &Path, file: &File, expected: &str) -> bool {
    file.metadata()
        .ok()
        .filter(|m| m.is_file())
        .and_then(|m| place_key(path, &m))
        .as_deref()
        == Some(expected)
}

// Called on a worker. ffmpeg reads the checked descriptor, never a reopened path.
#[unsafe(no_mangle)]
unsafe extern "C" fn tf_extract(
    src: *const c_char,
    dst: *const c_char,
    kind: i32,
    start: f64,
    end: f64,
    audio: i32,
    video: i32,
) -> i32 {
    if !start.is_finite() || start < 0. || !(0..=4).contains(&kind) {
        return 1;
    }
    let path = Path::new(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(src) }.to_bytes(),
    ));
    let out = Path::new(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(dst) }.to_bytes(),
    ));
    let Some(parent) = out.parent() else { return 1 };
    let Some(key) = LAST.lock().unwrap().as_ref().and_then(|s| s.key.clone()) else {
        return 2;
    };
    let Ok(file) = OpenOptions::new().read(true).custom_flags(4).open(path) else {
        return 2;
    };
    if !matches_source(path, &file, &key) {
        return 2;
    }
    let len = end - start;
    if kind >= 2
        && (!len.is_finite() || len <= 0. || len > [0., 0., 7200., 120., 15.][kind as usize] + 1e-6)
    {
        return 3;
    }
    if (kind == 2 && audio < 0) || (kind != 2 && video < 0) {
        return 4;
    }
    let Ok(input) = file.try_clone() else {
        return 2;
    };
    #[cfg(feature="bundle")]
    let bin = match std::env::current_exe().ok().and_then(|p|p.parent()?.parent().map(|c|c.join("Resources/media/bin"))) {
        Some(dir) if dir.join("ffmpeg").is_file() => dir,
        _ => return 3,
    };
    #[cfg(not(feature="bundle"))]
    let bin =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../app/native/runtime/darwin-arm64/bin");
    let mut cmd = Command::new(bin.join("ffmpeg"));
    cmd.stdin(Stdio::from(input)).args([
        "-nostdin",
        "-v",
        "error",
        "-n",
        "-protocol_whitelist",
        "fd",
        "-threads",
        "2",
        "-ss",
        &format!("{start:.6}"),
        "-i",
        "fd:",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
    ]);
    if kind >= 2 {
        cmd.args(["-t", &format!("{len:.6}")]);
    }
    if kind != 2 {
        cmd.args(["-map", &format!("0:{video}")]);
    }
    if audio >= 0 && (kind == 2 || kind == 3) {
        cmd.args(["-map", &format!("0:{audio}"), "-ar", "48000"]);
    }
    match kind {
        0 | 1 => {
            if kind == 0 {
                cmd.args(["-vf", "scale=192:-2"]);
            }
            cmd.args(["-frames:v", "1", "-c:v", "png", "-update", "1"]);
        }
        2 => {
            cmd.args(["-c:a", "pcm_s16le"]);
        }
        3 => {
            cmd.args([
                "-vf",
                "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                "-fps_mode",
                "passthrough",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
            ]);
        }
        _ => {
            cmd.args(["-vf",&format!("trim=duration={len:.6},fps=12:round=up,scale=w='min(720,iw)':h=-1:flags=lanczos,split[x][y];[x]palettegen[p];[y][p]paletteuse"),"-loop","0"]);
        }
    }
    static ID: AtomicUsize = AtomicUsize::new(0);
    let temp = parent.join(format!(
        ".tf-{}-{}",
        std::process::id(),
        ID.fetch_add(1, SeqCst)
    ));
    if fs::create_dir(&temp).is_err() {
        return 5;
    }
    let tmp = temp.join(
        [
            "thumb.png",
            "frame.png",
            "audio.wav",
            "clip.mp4",
            "loop.gif",
        ][kind as usize],
    );
    let result = (|| {
        let Ok(mut child) = cmd.args(["-threads", "2"]).arg(&tmp).spawn() else {
            return 6;
        };
        let began = std::time::Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(s)) if s.success() => break,
                Ok(Some(_)) => return 6,
                Ok(None)
                    if !QUITTING.load(SeqCst)
                        && began.elapsed().as_secs() < if kind == 0 { 5 } else { 300 } =>
                {
                    std::thread::sleep(Duration::from_millis(25))
                }
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return 6;
                }
            }
        }
        if !matches_source(path, &file, &key) {
            return 2;
        }
        if !fs::metadata(&tmp).is_ok_and(|m| m.len() > 0) {
            return 6;
        }
        if kind != 0 {
            let Ok(probe) = Command::new(bin.join("ffprobe"))
                .args([
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_type:format=duration",
                    "-of",
                    "json",
                ])
                .arg(&tmp)
                .output()
            else {
                return 6;
            };
            let Ok(v) = serde_json::from_slice::<serde_json::Value>(&probe.stdout) else {
                return 6;
            };
            if !probe.status.success()
                || !v["streams"].as_array().is_some_and(|a| {
                    a.iter()
                        .any(|s| s["codec_type"] == if kind == 2 { "audio" } else { "video" })
                })
            {
                return 6;
            }
            if kind >= 2
                && !v["format"]["duration"]
                    .as_str()
                    .and_then(|s| s.parse::<f64>().ok())
                    .is_some_and(|d| (d - len).abs() < 0.15)
            {
                return 6;
            }
        }
        if fs::hard_link(&tmp, out).is_err() {
            return 5;
        }
        0
    })();
    let _ = fs::remove_file(tmp);
    let _ = fs::remove_dir(temp);
    result
}
