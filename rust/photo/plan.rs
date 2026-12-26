//! 0.45-A. Pure planner for one raster layer. No file paths or system APIs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Size(pub u32, pub u32);
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Crop {
    pub x: u32,
    pub y: u32,
    pub size: Size,
}
#[derive(Clone, Copy)]
pub struct Document {
    pub revision: u64,
    pub source: [u8; 32],
    pub oriented: Size,
    pub crop: Crop,
    pub turns: u8,
    pub exposure_milli_ev: i32,
    pub canvas: Size,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Target {
    Preview,
    Png,
    #[cfg_attr(not(test), allow(dead_code, reason = "The geometry bridge only requests preview and PNG plans"))]
    Jpeg { matte: Option<[u8; 3]> },
}
#[derive(Debug, PartialEq, Eq)]
pub enum Step {
    ReadOriented([u8; 32], Size),
    Crop(Crop),
    Rotate(u8),
    Exposure(i32),
    Fit { canvas: Size, content: Crop },
    Flatten([u8; 3]),
    PreviewSize(Size),
    Srgb(Target),
}
fn fit(Size(w, h): Size, Size(x, y): Size) -> Size {
    let scale =
        |a: u32, b: u32, c: u32| ((a as u64 * b as u64 + c as u64 / 2) / c as u64).max(1) as u32;
    if w as u64 * y as u64 >= h as u64 * x as u64 {
        Size(x, scale(h, x, w))
    } else {
        Size(scale(w, y, h), y)
    }
}
pub fn plan(
    p: &Document,
    expected: u64,
    verified: [u8; 32],
    target: Target,
) -> Result<Vec<Step>, &'static str> {
    if expected != p.revision {
        return Err("STALE_REVISION");
    }
    if verified != p.source {
        return Err("SOURCE_CHANGED");
    }
    let Size(w, h) = p.oriented;
    let Size(x, y) = p.canvas;
    let Crop {
        x: left,
        y: top,
        size: Size(cw, ch),
    } = p.crop;
    if [w, h, x, y, cw, ch].contains(&0)
        || w.max(h) > 65535
        || w as u64 * h as u64 > 100_000_000
        || x.max(y) > 16384
        || x as u64 * y as u64 > 40_000_000
    {
        return Err("SIZE_LIMIT");
    }
    if cw > w || ch > h || left > w - cw || top > h - ch {
        return Err("INVALID_CROP");
    }
    if p.turns > 3 || p.exposure_milli_ev.unsigned_abs() > 5000 {
        return Err("INVALID_ADJUSTMENT");
    }
    let rotated = if p.turns % 2 == 1 {
        Size(ch, cw)
    } else {
        Size(cw, ch)
    };
    let mut steps = vec![
        Step::ReadOriented(p.source, p.oriented),
        Step::Crop(p.crop),
        Step::Rotate(p.turns),
        Step::Exposure(p.exposure_milli_ev),
    ];
    let Size(a, b) = fit(rotated, p.canvas);
    steps.push(Step::Fit {
        canvas: p.canvas,
        content: Crop {
            x: (x - a) / 2,
            y: (y - b) / 2,
            size: Size(a, b),
        },
    });
    match target {
        Target::Jpeg { matte: None } => return Err("MATTE_REQUIRED"),
        Target::Jpeg { matte: Some(color) } => steps.push(Step::Flatten(color)),
        Target::Preview if x.max(y) > 1600 => {
            steps.push(Step::PreviewSize(fit(p.canvas, Size(1600, 1600))))
        }
        _ => (),
    }
    steps.push(Step::Srgb(target));
    Ok(steps)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn doc() -> Document {
        Document {
            revision: 2,
            source: [1; 32],
            oriented: Size(4000, 3000),
            crop: Crop {
                x: 500,
                y: 0,
                size: Size(3000, 3000),
            },
            turns: 1,
            exposure_milli_ev: 0,
            canvas: Size(3840, 2160),
        }
    }
    fn run(p: &Document, t: Target) -> Result<Vec<Step>, &'static str> {
        plan(p, 2, [1; 32], t)
    }
    #[test]
    fn preview_geometry() {
        let a = run(&doc(), Target::Preview).unwrap();
        let b = run(&doc(), Target::Png).unwrap();
        assert_eq!(a[..5], b[..5]);
        assert_eq!(a[5], Step::PreviewSize(Size(1600, 900)));
        assert_eq!(
            a[4],
            Step::Fit {
                canvas: doc().canvas,
                content: Crop {
                    x: 840,
                    y: 0,
                    size: Size(2160, 2160)
                }
            }
        )
    }
    #[test]
    fn source_guards() {
        assert_eq!(plan(&doc(), 1, [1; 32], Target::Png), Err("STALE_REVISION"));
        assert_eq!(plan(&doc(), 2, [2; 32], Target::Png), Err("SOURCE_CHANGED"))
    }
    #[test]
    fn bounds() {
        let mut d = doc();
        d.crop.x = u32::MAX;
        assert_eq!(run(&d, Target::Png), Err("INVALID_CROP"));
        d.canvas = Size(16000, 16000);
        assert_eq!(run(&d, Target::Preview), Err("SIZE_LIMIT"))
    }
    #[test]
    fn jpeg() {
        assert_eq!(
            run(&doc(), Target::Jpeg { matte: None }),
            Err("MATTE_REQUIRED")
        );
        assert_eq!(
            run(
                &doc(),
                Target::Jpeg {
                    matte: Some([255; 3])
                }
            )
            .unwrap()[5],
            Step::Flatten([255; 3])
        )
    }
    #[test]
    fn turn() {
        let mut d = doc();
        d.crop.size = Size(2000, 1000);
        d.canvas = Size(500, 1000);
        assert_eq!(
            run(&d, Target::Png).unwrap()[4],
            Step::Fit {
                canvas: d.canvas,
                content: Crop {
                    x: 0,
                    y: 0,
                    size: d.canvas
                }
            }
        )
    }
}
