use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io;
#[derive(Clone, Serialize, Deserialize)]
struct Clip {
    id: u64,
    asset: String,
    at: u64,
    start: u64,
    end: u64,
    video: bool,
    audio: bool,
}
impl Clip {
    fn out(&self) -> u64 {
        self.at + (self.end - self.start)
    }
}
#[derive(Default, Serialize, Deserialize)]
struct Plan {
    num: u64,
    den: u64,
    next: u64,
    clips: Vec<Clip>,
}
type Result<T> = std::result::Result<T, &'static str>;
fn check(ok: bool, msg: &'static str) -> Result<()> {
    if ok { Ok(()) } else { Err(msg) }
}
fn number(v: &Value) -> Result<u64> {
    v.as_u64()
        .filter(|x| *x <= 100_000_000)
        .ok_or("Invalid frame")
}
impl Plan {
    fn sample(&self, k: u64) -> u64 {
        (k * 48000 * self.den + self.num / 2) / self.num
    }
    fn apply(&mut self, c: &Value) -> Result<()> {
        let op = c["op"].as_str().ok_or("Missing operation")?;
        if op == "append" {
            let (num, den) = (number(&c["num"])?, number(&c["den"])?);
            check(
                den > 0 && den <= 10000 && num >= den && num <= 240 * den,
                "Unsupported frame rate",
            )?;
            if self.clips.is_empty() {
                self.num = num;
                self.den = den
            }
            check(
                self.num * den == num * self.den,
                "Use a matching frame rate",
            )?;
            let at = self.clips.iter().map(Clip::out).max().unwrap_or(0);
            self.next += 1;
            self.clips.push(Clip {
                id: self.next,
                asset: c["asset"].as_str().ok_or("Missing asset")?.into(),
                at,
                start: 0,
                end: number(&c["frames"])?,
                video: true,
                audio: c["audio"] == true,
            });
        } else {
            let id = number(&c["id"])?;
            let i = self
                .clips
                .iter()
                .position(|v| v.id == id)
                .ok_or("Select a clip")?;
            let mut v = self.clips[i].clone();
            match op {
                "move" => v.at = number(&c["at"])?,
                "split" | "in" | "out" => {
                    let at = number(&c["at"])?;
                    check(at > v.at && at < v.out(), "Put cursor inside clip")?;
                    let cut = v.start + (at - v.at);
                    if op == "split" {
                        self.next += 1;
                        self.clips.push(Clip {
                            id: self.next,
                            at,
                            start: cut,
                            ..v.clone()
                        });
                    }
                    if op == "in" {
                        v.start = cut;
                        v.at = at
                    } else {
                        v.end = cut
                    }
                }
                "unlink" => {
                    check(v.video && v.audio, "No linked sound")?;
                    self.next += 1;
                    self.clips.push(Clip {
                        id: self.next,
                        video: false,
                        ..v.clone()
                    });
                    v.audio = false
                }
                "link" => {
                    let j = self
                        .clips
                        .iter()
                        .position(|a| {
                            a.asset == v.asset
                                && a.at == v.at
                                && a.start == v.start
                                && a.end == v.end
                                && a.video != v.video
                                && a.audio != v.audio
                        })
                        .ok_or("Align matching source and trims first")?;
                    let (i, j) = if v.video { (i, j) } else { (j, i) };
                    self.clips[i].video = true;
                    self.clips[i].audio = true;
                    self.clips.remove(j);
                    return Ok(());
                }
                "delete" => {
                    self.clips.remove(i);
                    return Ok(());
                }
                _ => return Err("Unknown operation"),
            }
            self.clips[i] = v;
        }
        check(self.clips.len() <= 512, "Clip limit")?;
        self.clips.sort_by_key(|v| v.at);
        let (mut video, mut audio) = (0, 0);
        for v in &self.clips {
            check(v.start < v.end && v.out() <= 100_000_000, "Invalid length")?;
            if v.video {
                check(v.at >= video, "Video overlap")?;
                video = v.out()
            }
            if v.audio {
                check(v.at >= audio, "Audio overlap")?;
                audio = v.out()
            }
        }
        Ok(())
    }
}
fn run() -> Result<Value> {
    let (mut p, c): (Plan, Value) =
        serde_json::from_reader(io::stdin()).map_err(|_| "Invalid request")?;
    p.apply(&c)?;
    let audio:Vec<_>=p.clips.iter().filter(|v|v.audio).map(|v|json!({"id":v.id,"at":p.sample(v.at),"end":p.sample(v.out()),"source":p.sample(v.start)})).collect();
    Ok(json!({"plan":p,"audio":audio}))
}
fn main() {
    println!("{}", run().unwrap_or_else(|e| json!({"error":e})))
}
