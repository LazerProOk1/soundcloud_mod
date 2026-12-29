//! Fits the times of a text to the recording that plays. Texts are timed for one release; a
//! re-upload starts later, is cut or runs faster. The voice swells where a line begins, so the
//! lines are slid along the recording until most of them meet such a swell.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rodio::Source;
use rustfft::{num_complex::Complex, FftPlanner};

use crate::audio::decode::{is_ogg_opus, seekable_decoder, OpusSource};

const FRAME: usize = 1024;
const HOP: usize = 512;
/// The voice lies here; bass and cymbals do not.
const VOICE_HZ: (f64, f64) = (200.0, 4500.0);
const BANDS: usize = 10;
/// How far the average before and after a moment reaches.
const SIDE_SECS: f64 = 0.28;
/// Lengths this close say nothing about the pace: a text's length is often a rounded one.
const SAME_LENGTH: f64 = 0.006;
/// About one upload in eight runs this much faster than the release, title or no title. A length
/// shorter by just as much is proof enough, unless the voice says otherwise.
const USUAL_PACE: f64 = 0.981;
const MIN_LINES: usize = 10;
/// Marks closer than this are one: a word that opens a line, or two people at once.
const SAME_START_SECS: f64 = 0.12;
/// A word inside a line begins less clearly than the line, but there are many of them.
const WORD_WEIGHT: f32 = 0.4;
/// How far and at which paces a text is looked for when nothing known fits.
const WIDE_SECS: f64 = 30.0;
const WIDE_PACES: (f64, f64) = (0.72, 1.4);
/// How far from the voice the listener presses a line, at worst.
const TAP_SECS: f64 = 0.4;
/// Two neighbouring paces part by a quarter of a second over a song.
const PACE_STEP: f64 = 0.0012;
/// Among so many places some fit by chance: those that rarely happen have to fit better.
const ODD_PACE: f32 = 1.2;
const USUAL_PACE_COST: f32 = 0.6;
const FAR_COST: f32 = 0.02;
/// Texts of other songs get this far about once in forty times.
const SURE: (f32, f32) = (4.5, 0.7);
const LIKELY: (f32, f32) = (3.7, 0.45);
/// Nobody watches when a text is moved without being asked: once in a hundred.
const UNASKED: (f32, f32) = (5.0, 1.0);
/// A line marked by the listener leaves far fewer places to choose from, two leave almost none.
const ONE_TAP: (f32, f32) = (3.5, 0.7);
const TWO_TAPS: (f32, f32) = (2.0, 0.0);
/// Places that lengths of known recordings tell are few, and so is what fits there by chance. The
/// first one moves a text that nobody asked about.
const TOLD_UNASKED: (f32, f32) = (3.5, 0.0);
const TOLD_SURE: (f32, f32) = (4.0, 0.3);
const TOLD_LIKELY: (f32, f32) = (3.2, 0.0);
/// A text timed to the very recording is hardly ever off by more than the free part of a second,
/// and never by more than the reach; beyond the first each second costs.
const TOLD_SECS: f64 = 1.5;
const TOLD_FREE_SECS: f64 = 0.3;
const TOLD_SHIFT_COST: f32 = 2.0;
/// The lengths are nearly exact too, so a step away from the pace they tell costs as well.
const TOLD_PACE_STEP: f64 = 0.0008;
const TOLD_STEP_COST: f32 = 0.15;
/// What a place told by one release in e costs beside the one that most of them tell.
const RARE_COST: f32 = 0.5;
/// How clearly the voice has to speak against a pace that the title or the length proves.
const PROVED_LEAD: f32 = 1.0;
/// From here on the voice confirms a text where it stands, though another length speaks against it.
const STAYS_SCORE: f32 = 3.0;
/// From here on a place that lengths tell is more exact than the lengths alone.
const HEARD_SCORE: f32 = 2.5;
/// How much worse such a place may look and still go before one that nothing speaks for: a chorus
/// moved by a few bars often fits better than the song itself.
const TOLD_HEAD: f32 = 2.3;
/// More places than this nobody tries.
const MOST_PLACES: usize = 6;

/// The times of a text: where its lines begin and, if they are known, the words inside them.
#[derive(serde::Deserialize, Clone, Debug, Default)]
pub struct Times {
    pub lines: Vec<f64>,
    #[serde(default)]
    pub words: Vec<f64>,
}

/// A place known from elsewhere: `time * pace + shift`, and how much speaks for it.
#[derive(serde::Deserialize, Clone, Copy, Debug)]
pub struct Told {
    pub pace: f64,
    pub shift: f64,
    pub votes: f32,
}

/// `time * pace + shift` is when a line sounds here.
#[derive(serde::Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Fit {
    pub shift: f64,
    pub pace: f64,
    /// How far the place stands out among all others, in deviations.
    pub score: f32,
}

/// How far a place can be trusted.
#[derive(serde::Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Trust {
    /// Fits better than the rest, which says little.
    Guess,
    /// Looks right and has to be checked by ear.
    Likely,
    Sure,
}

/// A place found without trusting the length or the pace a text claims.
#[derive(serde::Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Place {
    pub shift: f64,
    pub pace: f64,
    pub score: f32,
    pub trust: Trust,
}

/// How sharply the voice swells at every moment of a recording.
pub struct Swells {
    rise: Vec<f32>,
    hop: f64,
}

impl Swells {
    pub fn of<S: Source<Item = f32>>(source: S) -> Option<Self> {
        let channels = source.channels().get() as usize;
        let rate = source.sample_rate().get() as f64;
        // About 22 kHz is plenty for the voice, and twice as fast.
        let step = ((rate / 22_050.0).round() as usize).max(1);
        let hop = HOP as f64 * step as f64 / rate;
        let bin = rate / step as f64 / FRAME as f64;
        let (low, high) = ((VOICE_HZ.0 / bin) as usize, (VOICE_HZ.1 / bin) as usize);
        let width = high - low;
        let edges: Vec<usize> = (0..=BANDS)
            .map(|b| match b {
                0 => 0,
                b => (width as f64).powf(0.2 + 0.8 * b as f64 / BANDS as f64) as usize,
            })
            .collect();

        let fft = FftPlanner::<f32>::new().plan_fft_forward(FRAME);
        let window: Vec<f32> = (0..FRAME)
            .map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / FRAME as f32).cos())
            .collect();
        // Both views of the sound: all of the middle, and the middle without what is at the sides
        // too, where the voice is usually alone.
        let mut whole: Vec<[f32; BANDS]> = Vec::new();
        let mut centre: Vec<[f32; BANDS]> = Vec::new();
        let mut held: Vec<Complex<f32>> = Vec::with_capacity(FRAME);
        let mut buf = vec![Complex::default(); FRAME];
        let (mut left, mut right, mut n) = (0.0f32, 0.0f32, 0usize);
        for (i, sample) in source.enumerate() {
            let channel = i % channels;
            if channel == 0 {
                left += sample;
            }
            if channel == 1 || channels == 1 {
                right += sample;
            }
            if channel + 1 < channels {
                continue;
            }
            n += 1;
            if n < step {
                continue;
            }
            // One transform for two real signals: the middle and the side.
            held.push(Complex::new(left + right, left - right) / (2 * step) as f32);
            (left, right, n) = (0.0, 0.0, 0);
            if held.len() < FRAME {
                continue;
            }
            for (out, (x, w)) in buf.iter_mut().zip(held.iter().zip(&window)) {
                *out = x * w;
            }
            fft.process(&mut buf);
            let (mut all, mut mid) = ([1e-6f32; BANDS], [1e-6f32; BANDS]);
            for band in 0..BANDS {
                for k in low + edges[band]..low + edges[band + 1] {
                    let (a, b) = (buf[k], buf[FRAME - k].conj());
                    let (m, s) = ((a + b).norm() / 2.0, (a - b).norm() / 2.0);
                    all[band] += m * m;
                    mid[band] += (m - s).max(0.0).powi(2);
                }
            }
            whole.push(all.map(f32::ln));
            centre.push(mid.map(f32::ln));
            held.drain(..HOP);
        }

        let side = (SIDE_SECS / hop).round() as usize;
        if whole.len() < side * 4 {
            return None;
        }
        let (a, b) = (swell(&whole, side), swell(&centre, side));
        let sum: Vec<f32> = a.iter().zip(&b).map(|(a, b)| (a + b) / 2.0).collect();
        Some(Self {
            rise: soften(&sum, 3),
            hop,
        })
    }

    fn duration(&self) -> f64 {
        self.rise.len() as f64 * self.hop
    }

    /// Where the text belongs in this recording, or None when the sound does not tell for sure. A
    /// score of zero says that only the lengths speak for the place.
    /// `made_for` is the length of the recording the text was timed to; `repaced` says that this one
    /// is a sped up or slowed down version of it; `told` are the places known from elsewhere.
    pub fn fit(
        &self,
        times: &Times,
        made_for: Option<f64>,
        repaced: bool,
        told: &[Told],
    ) -> Option<Fit> {
        if times.lines.len() < MIN_LINES {
            return None;
        }
        let marks = Mark::all(times);
        let (told, found) = (self.told(&marks, told), self.search(&marks, &[]));
        // What the voice says clearly goes before what the lengths say.
        let known = told.first().map_or(0.0, |fit| fit.score + TOLD_HEAD);
        if passes(&found, UNASKED) && found[0].score >= known {
            return found.first().copied();
        }
        if passes(&told, TOLD_UNASKED) {
            return told.first().copied();
        }
        // Too little is heard to be sure, but of two paces one has to be chosen: another length
        // means another pace more often than a cut.
        let ratio = self.duration() / made_for.filter(|d| *d > 0.0)?;
        if !(0.6..1.7).contains(&ratio) || (ratio - 1.0).abs() < SAME_LENGTH {
            return None;
        }
        let proved = repaced || (ratio - USUAL_PACE).abs() < 0.005;
        let score = |pace| self.told_at(&marks, pace, 0.0).score;
        let own = score(1.0);
        let lead = score(ratio) - own;
        if lead < if proved { -PROVED_LEAD } else { 0.0 } || !proved && (ratio - 1.0).abs() > 0.1 {
            let stays = Fit { shift: 0.0, pace: 1.0, score: own };
            return Some(stays).filter(|_| own >= STAYS_SCORE);
        }
        let heard = told.first().filter(|fit| fit.pace != 1.0 && fit.score >= HEARD_SCORE);
        Some(heard.copied().unwrap_or(Fit { shift: 0.0, pace: ratio, score: 0.0 }))
    }

    /// Where a text may belong, looked for far and at any pace, the best place first. `taps` are
    /// lines the listener has marked, as pairs of the line's own time and the moment it was heard:
    /// they leave one place or none. `told` are the places known from elsewhere.
    pub fn places(&self, times: &Times, taps: &[(f64, f64)], told: &[Told]) -> Vec<Place> {
        if times.lines.len() < MIN_LINES {
            return Vec::new();
        }
        let marks = Mark::all(times);
        let found = self.search(&marks, taps);
        if !taps.is_empty() {
            let enough = if taps.len() == 1 { ONE_TAP } else { TWO_TAPS };
            let fits = passes(&found, enough);
            return trusted(&found, enough, enough).filter(|_| fits).take(1).collect();
        }
        ranked(&marks, &self.told(&marks, told), &found)
    }

    /// The places that are known from elsewhere, put right by the voice, the best first.
    fn told(&self, marks: &[Mark], told: &[Told]) -> Vec<Fit> {
        let most = told.iter().map(|told| told.votes).fold(f32::MIN_POSITIVE, f32::max);
        let mut found: Vec<Fit> = (told.iter())
            .map(|&Told { pace, shift, votes }| {
                let fit = self.told_at(marks, pace, shift);
                let rare = RARE_COST * (most / votes.max(f32::MIN_POSITIVE)).ln();
                Fit { score: fit.score - rare, ..fit }
            })
            .collect();
        found.sort_by(|a, b| b.score.total_cmp(&a.score));
        distinct(marks, found.into_iter(), |fit| (fit.pace, fit.shift))
    }

    fn told_at(&self, marks: &[Mark], pace: f64, shift: f64) -> Fit {
        let near = (shift - TOLD_SECS, shift + TOLD_SECS);
        self.exact(marks, pace, near, (TOLD_PACE_STEP, TOLD_STEP_COST), |at| {
            TOLD_SHIFT_COST * ((at - shift).abs() - TOLD_FREE_SECS).max(0.0) as f32
        })
    }

    /// The best of all paces and shifts, one after another. With `taps` only what goes through all
    /// of them is tried.
    fn search(&self, marks: &[Mark], taps: &[(f64, f64)]) -> Vec<Fit> {
        let reach = |pace: f64| {
            let through = |(from, to): (f64, f64), (line, heard): &(f64, f64)| {
                let shift = heard - line * pace;
                (from.max(shift - TAP_SECS), to.min(shift + TAP_SECS))
            };
            let all = if taps.is_empty() { WIDE_SECS } else { f64::MAX };
            Some(taps.iter().fold((-all, all), through)).filter(|(from, to)| from <= to)
        };
        let cost = |pace: f64| match pace {
            1.0 => 0.0,
            p if (p - USUAL_PACE).abs() < 0.002 || (p * USUAL_PACE - 1.0).abs() < 0.002 => {
                USUAL_PACE_COST
            }
            _ => ODD_PACE,
        };
        let far = |secs: f64| FAR_COST * (secs.abs() - 5.0).max(0.0) as f32;
        let steps = ((WIDE_PACES.1 - WIDE_PACES.0) / PACE_STEP) as usize;
        let mut tries: Vec<Fit> = (0..=steps)
            .map(|i| WIDE_PACES.0 + i as f64 * PACE_STEP)
            // The pace of the text itself is tried exactly, not nearly.
            .filter(|pace| (pace - 1.0).abs() > PACE_STEP * 0.6)
            .chain([1.0])
            .filter_map(|pace| {
                let (score, shift) = self.top(marks, pace, reach(pace)?, far);
                Some(Fit { shift, pace, score: score - cost(pace) })
            })
            .collect();
        tries.sort_by(|a, b| b.score.total_cmp(&a.score));
        // Between two steps of the pace the end of a long song is still a little off. How far the
        // place is does not count any more: it would pull the lines back.
        distinct(marks, tries.into_iter(), |fit| (fit.pace, fit.shift))
            .into_iter()
            .map(|Fit { shift, pace, score }| {
                let near = (shift - 0.6, shift + 0.6);
                Fit { score, ..self.exact(marks, pace, near, (PACE_STEP / 6.0, 0.0), |_| 0.0) }
            })
            .collect()
    }

    /// The best place at a pace that is nearly known. The pace of the text itself is not touched.
    fn exact(
        &self,
        marks: &[Mark],
        pace: f64,
        near: (f64, f64),
        (step, step_cost): (f64, f32),
        shift_cost: impl Fn(f64) -> f32,
    ) -> Fit {
        (-6i8..=6)
            .filter(|i| pace != 1.0 || *i == 0)
            .map(|i| {
                let pace = pace + f64::from(i) * step;
                let (score, shift) = self.top(marks, pace, near, &shift_cost);
                Fit { shift, pace, score: score - step_cost * f32::from(i.abs()) }
            })
            .fold(Fit { shift: 0.0, pace, score: f32::MIN }, |a, b| if b.score > a.score { b } else { a })
    }

    /// The best shift at one pace. Lines that fall outside the recording speak against it.
    fn top(
        &self,
        marks: &[Mark],
        pace: f64,
        (from, to): (f64, f64),
        cost: impl Fn(f64) -> f32,
    ) -> (f32, f64) {
        let first = (from / self.hop).round() as i64;
        let count = ((to - from) / self.hop) as usize + 1;
        let (mut sums, mut weights) = (vec![0.0f32; count], vec![0.0f32; count]);
        let mut total = 0.0;
        for mark in marks {
            let square = mark.weight * mark.weight;
            total += square;
            let at = (mark.time * pace / self.hop).round() as i64 + first;
            let skip = (-at).clamp(0, count as i64) as usize;
            let rises = &self.rise[(at.max(0) as usize).min(self.rise.len())..];
            for ((sum, weight), rise) in
                (sums[skip..].iter_mut().zip(&mut weights[skip..])).zip(rises)
            {
                // One crash must not outweigh ten lines.
                *sum += mark.weight * rise.clamp(-1.5, 2.5);
                *weight += square;
            }
        }
        let score = |i: usize| {
            let secs = (first + i as i64) as f64 * self.hop;
            sums[i] / weights[i].max(0.8 * total).sqrt() - cost(secs)
        };
        let best = (0..count).max_by(|&a, &b| score(a).total_cmp(&score(b))).unwrap_or(0);
        (score(best), (first + best as i64) as f64 * self.hop)
    }
}

/// The recording that was listened to last: its text is tried many times, and hearing it takes
/// a second.
static HEARD: Mutex<Option<(PathBuf, Arc<Swells>)>> = Mutex::new(None);

/// Listens to an audio file; None when it is too short to say anything.
pub fn hear(path: &Path) -> Result<Option<Arc<Swells>>, String> {
    let mut heard = HEARD.lock().map_err(|e| e.to_string())?;
    if let Some((_, swells)) = heard.as_ref().filter(|(known, _)| known == path) {
        return Ok(Some(swells.clone()));
    }
    let bytes: Arc<[u8]> = std::fs::read(path).map_err(|e| e.to_string())?.into();
    let opus = |bytes| OpusSource::new(bytes).map_err(|e| format!("decode: {e}"));
    let swells = if is_ogg_opus(&bytes) {
        Swells::of(opus(bytes)?)
    } else {
        match seekable_decoder(&bytes) {
            Ok(source) => Swells::of(source),
            Err(_) => Swells::of(opus(bytes)?),
        }
    };
    let swells = swells.map(Arc::new);
    *heard = swells.clone().map(|swells| (path.to_path_buf(), swells));
    Ok(swells)
}

/// Whether the first of the places is good enough and clearly better than the next one.
fn passes(found: &[Fit], (least, clear): (f32, f32)) -> bool {
    let next = found.get(1).map_or(0.0, |fit| fit.score);
    (found.first()).is_some_and(|fit| fit.score >= least && fit.score - next >= clear)
}

/// The same places with a word on how far each can be trusted. Only the first one stands out.
fn trusted(
    found: &[Fit],
    sure: (f32, f32),
    likely: (f32, f32),
) -> impl Iterator<Item = Place> + use<'_> {
    let first = match () {
        () if passes(found, sure) => Trust::Sure,
        () if passes(found, likely) => Trust::Likely,
        () => Trust::Guess,
    };
    (found.iter().enumerate()).map(move |(i, &Fit { shift, pace, score })| Place {
        shift,
        pace,
        score,
        trust: if i == 0 { first } else { Trust::Guess },
    })
}

/// All places worth trying, the best first; only that one can be more than a guess.
fn ranked(marks: &[Mark], told: &[Fit], found: &[Fit]) -> Vec<Place> {
    let mut places: Vec<(f32, Place)> = trusted(told, TOLD_SURE, TOLD_LIKELY)
        .map(|place| (place.score + TOLD_HEAD, place))
        .chain(trusted(found, SURE, LIKELY).map(|place| (place.score, place)))
        .collect();
    places.sort_by(|(a, _), (b, _)| b.total_cmp(a));
    let mut places = distinct(marks, places.into_iter().map(|(_, place)| place), |p| (p.pace, p.shift));
    for place in places.iter_mut().skip(1) {
        place.trust = Trust::Guess;
    }
    places
}

/// Leaves out what puts the lines where an earlier place has put them already.
fn distinct<T: Copy>(
    marks: &[Mark],
    places: impl Iterator<Item = T>,
    at: impl Fn(&T) -> (f64, f64),
) -> Vec<T> {
    let ends = [marks[0].time, marks[marks.len() - 1].time];
    let mut kept: Vec<T> = Vec::new();
    for place in places {
        let (pace, shift) = at(&place);
        let same = |other: &T| {
            let (p, s) = at(other);
            ends.iter().all(|end| (end * (pace - p) + shift - s).abs() <= 1.0)
        };
        if !kept.iter().any(same) {
            kept.push(place);
        }
        if kept.len() == MOST_PLACES {
            break;
        }
    }
    kept
}

/// A moment of the text where the voice should come in, and how clearly.
#[derive(Clone, Copy)]
struct Mark {
    time: f64,
    weight: f32,
}

impl Mark {
    fn all(times: &Times) -> Vec<Self> {
        let mut before = f64::NEG_INFINITY;
        let mut marks = Vec::new();
        for &time in &times.lines {
            let pause = (time - before).min(6.0);
            before = time;
            // After a pause the voice comes in clearly; lines on each other's heels tell nothing.
            if pause >= 0.35 {
                let weight = 0.7 + 0.1 * pause as f32;
                marks.push(Self { time, weight });
            }
        }
        before = f64::NEG_INFINITY;
        for &time in &times.words {
            let near = |other: f64| (time - other).abs() < SAME_START_SECS;
            if near(before) {
                continue;
            }
            before = time;
            if !times.lines.iter().any(|line| near(*line)) {
                marks.push(Self { time, weight: WORD_WEIGHT });
            }
        }
        marks.sort_by(|a, b| a.time.total_cmp(&b.time));
        marks
    }
}

/// The average and the usual distance from it.
fn level(values: &[f32]) -> (f32, f32) {
    let count = values.len() as f32;
    let mean = values.iter().sum::<f32>() / count;
    let spread = (values.iter().map(|v| (v - mean).powi(2)).sum::<f32>() / count).sqrt();
    (mean, spread.max(1e-6))
}

/// Average level after a moment minus the one before it, over all bands, evened out.
fn swell(levels: &[[f32; BANDS]], side: usize) -> Vec<f32> {
    let mut sums = vec![[0.0f64; BANDS]; levels.len() + 1];
    for (i, level) in levels.iter().enumerate() {
        for band in 0..BANDS {
            sums[i + 1][band] = sums[i][band] + f64::from(level[band]);
        }
    }
    let mean = |a: usize, b: usize, band: usize| (sums[b][band] - sums[a][band]) / (b - a) as f64;
    let mut out: Vec<f32> = (0..levels.len())
        .map(|i| {
            if i < 2 || i + 2 > levels.len() {
                return 0.0;
            }
            let (from, to) = (i.saturating_sub(side), (i + side).min(levels.len()));
            (0..BANDS)
                .map(|b| (mean(i, to, b) - mean(from, i, b)).clamp(-1.0, 3.0) as f32)
                .sum()
        })
        .collect();
    let (mean, spread) = level(&out);
    for v in &mut out {
        *v = (*v - mean) / spread;
    }
    out
}

/// A triangular average: a line marked a little early or late still meets its swell.
fn soften(values: &[f32], reach: usize) -> Vec<f32> {
    (0..values.len())
        .map(|i| {
            let from = i.saturating_sub(reach);
            let to = (i + reach + 1).min(values.len());
            let (mut sum, mut total) = (0.0, 0.0);
            for (j, value) in (from..).zip(&values[from..to]) {
                let weight = 1.0 - i.abs_diff(j) as f32 / (reach + 1) as f32;
                sum += value * weight;
                total += weight;
            }
            sum / total
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::num::NonZero;

    use super::*;

    const RATE: u32 = 22_050;

    /// Uneven starts, as in a song: evenly spaced lines would fit at every step.
    fn times() -> Vec<f64> {
        (0..24)
            .map(|i| 6.0 + 4.0 * i as f64 + [0.0, 0.7, 0.2, 1.1, 0.4][i % 5])
            .collect()
    }

    fn text() -> Times {
        Times { lines: times(), words: Vec::new() }
    }

    /// What the lengths tell: most releases are `made_for` long, some as long as this one.
    fn told(swells: &Swells, made_for: f64) -> Vec<Told> {
        let at = |pace, votes| Told { pace, shift: 0.0, votes };
        let ratio = swells.duration() / made_for;
        let ratio = if (ratio - 1.0).abs() < 0.002 { 1.0 } else { ratio };
        vec![at(ratio, 8.0), at(1.0, 1.0), at(USUAL_PACE, 1.0)]
    }

    fn fitted(swells: &Swells, made_for: f64, repaced: bool) -> Option<Fit> {
        swells.fit(&text(), Some(made_for), repaced, &told(swells, made_for))
    }

    /// A quiet hum, with a loud voice for a second and a half where each line starts.
    fn song(starts: &[f64], secs: f64) -> Swells {
        let mut samples = Vec::new();
        for i in 0..(secs * RATE as f64) as usize {
            let t = i as f64 / RATE as f64;
            let sung = starts.iter().any(|s| (*s..*s + 1.5).contains(&t));
            let tone = |hz: f64| (std::f64::consts::TAU * hz * t).sin();
            let voice = tone(300.0) + tone(700.0) + tone(1500.0) + tone(3000.0);
            samples.push((tone(500.0) * 0.01 + if sung { voice * 0.1 } else { 0.0 }) as f32);
        }
        let (channels, rate) = (NonZero::new(1).unwrap(), NonZero::new(RATE).unwrap());
        Swells::of(rodio::buffer::SamplesBuffer::new(channels, rate, samples)).unwrap()
    }

    #[test]
    fn finds_a_later_start() {
        let starts: Vec<f64> = times().iter().map(|t| t + 7.4).collect();
        let fit = fitted(&song(&starts, 117.4), 110.0, false).unwrap();
        assert!((fit.shift - 7.4).abs() < 0.15 && fit.pace == 1.0, "{fit:?}");
    }

    #[test]
    fn finds_the_pace_of_a_sped_up_version() {
        let starts: Vec<f64> = times().iter().map(|t| t / 1.25).collect();
        let fit = fitted(&song(&starts, 88.0), 110.0, true).unwrap();
        let last = times()[23];
        let off = (last * fit.pace + fit.shift - last / 1.25).abs();
        assert!(off < 0.3 && fit.shift.abs() < 0.3, "{fit:?}");
    }

    #[test]
    fn leaves_a_text_that_was_timed_to_the_sped_up_version() {
        let fit = fitted(&song(&times(), 110.0), 137.5, true);
        assert!(fit.is_none_or(|fit| fit.pace == 1.0 && fit.shift.abs() < 0.15), "{fit:?}");
    }

    #[test]
    fn hears_a_faster_upload_that_does_not_say_so() {
        let starts: Vec<f64> = times().iter().map(|t| t * 0.96).collect();
        let fit = fitted(&song(&starts, 105.6), 110.0, false).unwrap();
        let off = |t: f64| (t * fit.pace + fit.shift - t * 0.96).abs();
        assert!(off(times()[0]) < 0.3 && off(times()[23]) < 0.3, "{fit:?}");
        // The same length for another reason: the end is cut, the pace is not touched.
        let cut = fitted(&song(&times(), 105.6), 110.0, false);
        assert!(cut.is_none_or(|fit| fit.pace == 1.0), "{cut:?}");
    }

    #[test]
    fn trusts_the_usual_pace_when_the_voice_is_not_heard() {
        let paced = fitted(&song(&[], 107.9), 110.0, false).unwrap();
        assert!((paced.pace - USUAL_PACE).abs() < 0.002 && paced.shift == 0.0, "{paced:?}");
        assert_eq!(fitted(&song(&[], 106.0), 110.0, false), None);
        // The voice is where the text puts it: the length does not matter.
        let fit = fitted(&song(&times(), 107.9), 110.0, false).unwrap();
        assert!(fit.pace == 1.0 && fit.shift.abs() < 0.15, "{fit:?}");
    }

    #[test]
    fn says_when_a_text_for_another_length_stands_right() {
        // Every third line is heard: too little to move a text, enough to leave it where it is.
        let starts: Vec<f64> = times().into_iter().step_by(3).collect();
        let fit = fitted(&song(&starts, 110.0), 125.0, false).unwrap();
        assert!(fit.pace == 1.0 && fit.shift == 0.0 && fit.score >= STAYS_SCORE, "{fit:?}");
        assert_eq!(fitted(&song(&[], 110.0), 125.0, false), None);
    }

    #[test]
    fn places_a_text_that_starts_far_away_at_another_pace() {
        let starts: Vec<f64> = times().iter().map(|t| t * 0.93 + 21.0).collect();
        let place = song(&starts, 130.0).places(&text(), &[], &[])[0];
        let off = |t: f64| (t * place.pace + place.shift - (t * 0.93 + 21.0)).abs();
        assert!(place.trust == Trust::Sure && off(times()[0]) < 0.3 && off(times()[23]) < 0.3, "{place:?}");
        // At its own pace the pace is left alone, not nearly alone.
        let starts: Vec<f64> = times().iter().map(|t| t - 3.5).collect();
        let place = song(&starts, 110.0).places(&text(), &[], &[])[0];
        assert!(place.pace == 1.0 && (place.shift + 3.5).abs() < 0.15, "{place:?}");
        assert!(song(&[], 110.0).places(&text(), &[], &[]).iter().all(|place| place.trust == Trust::Guess));
    }

    #[test]
    fn moves_a_text_without_being_asked() {
        // Cut far into the song and faster, and nothing says so.
        let starts: Vec<f64> = times().iter().map(|t| t * 0.93 + 21.0).collect();
        let fit = song(&starts, 130.0).fit(&text(), None, false, &[]).unwrap();
        assert!((fit.pace - 0.93).abs() < 0.003 && (fit.shift - 21.0).abs() < 0.3, "{fit:?}");
    }

    #[test]
    fn goes_through_the_lines_that_were_marked() {
        let starts: Vec<f64> = times().iter().map(|t| t * 1.05 + 40.0).collect();
        let swells = song(&starts, 170.0);
        let tap = |i: usize, off: f64| (times()[i], starts[i] + off);
        for taps in [vec![tap(2, 0.25)], vec![tap(2, 0.25), tap(15, -0.2)]] {
            let place = swells.places(&text(), &taps, &[])[0];
            let off = |i: usize| (times()[i] * place.pace + place.shift - starts[i]).abs();
            assert!(place.trust == Trust::Sure && off(0) < 0.3 && off(23) < 0.3, "{place:?}");
        }
        // Without help it is farther than anything that is looked at.
        assert!(swells.places(&text(), &[], &[]).iter().all(|place| place.shift < 31.0));
        // Marks that contradict each other lead nowhere.
        assert_eq!(swells.places(&text(), &[tap(2, 0.0), tap(3, 9.0)], &[]), []);
    }

    #[test]
    fn hears_the_words_inside_the_lines() {
        // The lines come in at a place of their own, the words tell which of two it is.
        let word = |t: &f64| t + 1.9;
        let both: Vec<f64> = times().iter().flat_map(|t| [*t, word(t)]).collect();
        let swells = song(&both, 110.0);
        let words = times().iter().map(word).collect();
        let score = |times: &Times| swells.places(times, &[], &told(&swells, 110.0))[0].score;
        assert!(score(&Times { words, ..text() }) > score(&text()));
    }

    #[test]
    fn believes_what_most_releases_tell() {
        // Sung as the text says; one odd release would have it a little faster.
        let swells = song(&times(), 110.0);
        let odd = Told { pace: 0.99, shift: 0.0, votes: 1.0 };
        let place = swells.places(&text(), &[], &[vec![odd], told(&swells, 110.0)].concat())[0];
        assert!(place.pace == 1.0 && place.shift.abs() < 0.15, "{place:?}");
    }

    #[test]
    fn does_not_guess() {
        // A steady tone says nothing, and neither do a few lines.
        assert_eq!(fitted(&song(&[], 110.0), 110.0, false), None);
        let few = Times { lines: times()[..5].to_vec(), words: Vec::new() };
        assert_eq!(song(&times(), 110.0).fit(&few, Some(110.0), false, &[]), None);
    }
}
