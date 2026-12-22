use serde_json::{Value as V, json};
type R = Result<V, &'static str>;
pub const BUILD: &str = if cfg!(feature = "checkpoint") {
    "R4-C.1"
} else {
    "R4-C"
};
fn pending(v: &V) -> bool {
    v.is_object()
        && !matches!(
            v["phase"].as_str(),
            Some("complete" | "failed" | "cancelled" | "interrupted" | "unavailable")
        )
}
pub fn apply(q: &V) -> R {
    match q["op"].as_str() {
        Some("compat") => {
            let mismatch = ["app", "bridge", "schema"]
                .iter()
                .any(|k| q["expected"].get(*k).is_some_and(|v| v != &q["actual"][k]));
            Ok(
                json!({"compatible":!mismatch,"code":if mismatch{"STALE_CONNECTION"}else{"OK"},"build":BUILD}),
            )
        }
        Some("recover") => {
            let rows = q["jobs"].as_array().ok_or("INVALID_JOBS")?;
            Ok(json!(
                rows.iter()
                    .enumerate()
                    .filter(|(_, r)| pending(r))
                    .map(|(i, _)| i)
                    .collect::<Vec<_>>()
            ))
        }
        Some("cancel") => {
            if !pending(q) || q["phase"] == "committing" {
                Err("NOT_CANCELLABLE")
            } else {
                Ok(json!("cancelling"))
            }
        }
        Some(op @ ("rangePlan" | "inspectPlan")) => {
            let times = q["frames"]
                .as_array()
                .ok_or("INVALID_FRAMES")?
                .iter()
                .map(|x| x.as_f64().ok_or("INVALID_FRAMES"))
                .collect::<Result<Vec<_>, _>>()?;
            let first = *times.first().ok_or("INVALID_FRAMES")?;
            let duration = q["duration"].as_f64().ok_or("INVALID_FRAMES")?;
            if times.windows(2).any(|p| p[0] >= p[1]) {
                return Err("INVALID_FRAMES");
            }
            let containing = |t: f64| times.partition_point(|x| *x <= t + 1e-9).saturating_sub(1);
            if op == "inspectPlan" {
                let err = "INVALID_INSPECTION_TIMES";
                let list = q["times"].as_array().ok_or(err)?;
                if !(1..=48).contains(&list.len()) {
                    return Err(err);
                }
                let mut indices = Vec::new();
                for x in list {
                    let t = x.as_f64().ok_or(err)?;
                    if t < first.max(0.) || t >= duration {
                        return Err(err);
                    }
                    indices.push(containing(t));
                }
                Ok(json!(indices))
            } else {
                let a = q["start"].as_f64().ok_or("INVALID_RANGE")?;
                let b = q["end"].as_f64().ok_or("INVALID_RANGE")?;
                if a < first || b <= a || b > duration + 1e-8 || b - a > 30. {
                    return Err("INVALID_RANGE");
                }
                let i = containing(a);
                let j = times.partition_point(|x| *x < b - 1e-9);
                let start = times[i];
                let end = times.get(j).copied().unwrap_or(duration);
                if end - start > 30.001 {
                    return Err("INVALID_RANGE");
                }
                Ok(json!({"startIndex":i,"endIndex":j,"start":start,"end":end}))
            }
        }
        _ => Err("INVALID_ACTION"),
    }
}
