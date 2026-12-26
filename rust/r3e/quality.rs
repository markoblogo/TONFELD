// Managed renditions only. The caller supplies measured segment rates including
// audio and overhead, and the lowest independently readable rendition.
#[derive(Debug, PartialEq)]
pub enum Choice {
    Play(usize),
    Wait(usize),
    Unreadable(usize),
    NoVideo,
}
pub fn choose(
    rates: &[u32],
    available: u32,
    readable: Option<usize>,
    text: bool,
    wait: bool,
) -> Choice {
    if rates.is_empty() || rates[0] == 0 || rates.windows(2).any(|p| p[0] >= p[1]) {
        return Choice::NoVideo;
    }
    let fits = |i: usize, margin: u64| u64::from(rates[i]) * 100 <= u64::from(available) * margin;
    let auto = (0..rates.len()).rfind(|&i| fits(i, 80)).unwrap_or(0);
    if !text {
        return Choice::Play(auto);
    }
    let Some(min) = readable.filter(|&i| i < rates.len()) else {
        return Choice::Unreadable(auto);
    };
    if auto >= min {
        Choice::Play(auto)
    } else if fits(min, 95) {
        Choice::Play(min)
    } else if wait {
        Choice::Wait(min)
    } else {
        Choice::Unreadable(auto)
    }
}

#[cfg(test)]
mod tests {
    use super::{Choice::*, choose};
    #[test]
    fn budget() {
        let r = &[400, 900, 3000];
        assert_eq!(choose(r, 1000, Some(1), false, false), Play(0));
        assert_eq!(choose(r, 1000, Some(1), true, false), Play(1));
        assert_eq!(choose(r, 8000, Some(1), true, false), Play(2));
        assert_eq!(choose(r, 500, Some(1), true, true), Wait(1));
        assert_eq!(choose(r, 500, Some(1), true, false), Unreadable(0));
        assert_eq!(choose(r, 8000, None, true, true), Unreadable(2));
        assert_eq!(choose(&[20, 10], 1000, Some(0), true, true), NoVideo);
        assert_eq!(choose(&[], 0, None, false, false), NoVideo);
    }
}

// Three-level managed feeds. Positive height means playable, negative height
// requests waiting. Zero means no eligible quality in the selected mode.
#[unsafe(no_mangle)]
pub extern "C" fn tf_screen_height(
    low: u32,
    mid: u32,
    high: u32,
    budget: u32,
    min_height: u32,
    mode: u32,
) -> i32 {
    let heights = [360, 720, 1080];
    let floor = heights
        .iter()
        .position(|&h| h >= min_height && min_height != 0);
    if mode > 2 {
        return 0;
    }
    match choose(&[low, mid, high], budget, floor, mode != 0, mode == 2) {
        Choice::Play(i) => heights[i] as i32,
        Choice::Wait(i) => -(heights[i] as i32),
        Choice::Unreadable(_) | Choice::NoVideo => 0,
    }
}

#[test]
fn managed_modes() {
    for (budget, mode, expected) in [
        (8000, 0, 1080),
        (1000, 0, 360),
        (1000, 1, 720),
        (600, 1, 0),
        (600, 2, -720),
    ] {
        assert_eq!(
            tf_screen_height(506, 872, 2585, budget, 720, mode),
            expected
        );
    }
    assert_eq!(tf_screen_height(506, 872, 2585, 8000, 1440, 1), 0);
}

// One estimator per playback. kb/s = bytes * 8000 / microseconds.
// A falling sample caps the estimate immediately. Require two adequate
// transfers before upgrading to avoid oscillation near the upper boundary.
#[repr(C)]
#[derive(Default)]
pub struct Network {
    fast: u32,
    slow: u32,
    last: u32,
    good: u32,
    current: u32,
}
impl Network {
    pub fn sample(&mut self, bytes: u32, micros: u32) {
        if bytes < 4096 || micros == 0 {
            return;
        }
        let rate = (u64::from(bytes) * 8000 / u64::from(micros)).clamp(1, 1_000_000) as u32;
        self.fast = if self.fast == 0 {
            rate
        } else {
            (self.fast + 3 * rate) / 4
        };
        self.slow = if self.slow == 0 {
            rate
        } else {
            (3 * self.slow + rate) / 4
        };
        self.last = rate;
        self.good = if rate >= 3500 {
            (self.good + 1).min(2)
        } else {
            0
        };
    }
    fn budget(&self) -> u32 {
        if self.last == 0 {
            1200
        } else {
            self.last.min(self.fast).min(self.slow)
        }
    }
    fn next(&mut self, mode: u32) -> i32 {
        let target = tf_screen_height(510, 880, 2590, self.budget(), 720, mode);
        let height = match target {
            1080 if self.current != 1080 && self.good < 2 => 720,
            0 if mode == 1 => 360,
            other => other,
        };
        self.current = height.unsigned_abs();
        height
    }
}
/// # Safety
/// Caller owns a zero-initialized Network exclusively on the stream reader.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_network_next(p: *mut Network, bytes: u32, us: u32, mode: u32) -> i32 {
    if p.is_null() || mode > 2 {
        return 0;
    }
    let state = unsafe { &mut *p };
    state.sample(bytes, us);
    state.next(mode)
}
#[test]
fn dynamic() {
    for mode in 0..=2 {
        let mut n = Network::default();
        assert_eq!(n.next(mode), 720);
        n.sample(50000, 50000);
        assert_eq!(n.next(mode), 720);
        n.sample(50000, 50000);
        assert_eq!(n.next(mode), 1080);
        n.sample(50000, 400000);
        assert_eq!(n.next(mode), if mode == 0 { 360 } else { 720 });
        n.sample(50000, 50000);
        assert_ne!(n.next(mode), 1080);
        n.sample(50000, 50000);
        assert_eq!(n.next(mode), 1080);
        n.sample(50000, 800000);
        assert_eq!(n.next(mode), if mode == 2 { -720 } else { 360 });
        let last = n.last;
        n.sample(0, 0);
        assert_eq!(last, n.last);
    }
}
