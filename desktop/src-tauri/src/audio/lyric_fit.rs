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
/// People mark the lines of a text this loosely.
const SLACK_SECS: f64 = 2.0;
/// The search never goes farther than this from where the lengths put the text.
const REACH_SECS: f64 = 15.0;
/// Another place that fits almost as well makes the answer a guess.
const CLEAR_LEAD: f32 = 0.5;
const MIN_SCORE: f32 = 3.2;
/// The same when the text's own length is not known, and the search goes far both ways.
const MIN_BLIND_SCORE: f32 = 4.0;
/// Lengths this close say nothing about the pace: a text's length is often a rounded one.
const SAME_LENGTH: f64 = 0.006;
/// How well the lines have to sit at another pace, and how much better than at their own.
const MIN_PACE_SCORE: f32 = 2.6;
const PACE_LEAD: f32 = 1.0;
/// About one upload in eight runs this much faster than the release, title or no title. A length
/// shorter by just as much is proof enough, unless the voice says otherwise.
const USUAL_PACE: f64 = 0.981;
/// Without a third of its lines the text has to land on the same spot.
const SAME_SPOT_SECS: f64 = 0.2;
const MIN_LINES: usize = 10;
/// How far and at which paces a text is looked for when its length is not trusted.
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
/// Places that lengths of known recordings tell are few, and so is what fits there by chance.
const TOLD_SECS: f64 = 1.5;
const TOLD_PACE_STEP: f64 = 0.0008;
const TOLD_SURE: (f32, f32) = (4.0, 0.3);
const TOLD_LIKELY: (f32, f32) = (3.2, 0.0);
/// How much worse such a place may look and still go before one that nothing speaks for: a chorus
/// moved by a few bars often fits better than the song itself.
const TOLD_HEAD: f32 = 2.0;
/// The same when the voice has already confirmed it.
const TOLD_SURE_HEAD: f32 = 2.8;
/// More places than this nobody tries.
const MOST_PLACES: usize = 6;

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

    /// How loudly the voice answers the lines at every shift within reach.
    fn answers(&self, lines: &[Line], pace: f64, reach: i32) -> Vec<f32> {
        (-reach..=reach)
            .map(|shift| {
                let (mut sum, mut weight) = (0.0f32, 0.0f32);
                for line in lines {
                    let at = (line.time * pace / self.hop).round() as i32 + shift;
                    if let Some(rise) = usize::try_from(at).ok().and_then(|i| self.rise.get(i)) {
                        // One crash must not outweigh ten lines.
                        sum += line.weight * rise.clamp(-1.5, 2.5);
                        weight += line.weight * line.weight;
                    }
                }
                sum / weight.max(1.0).sqrt()
            })
            .collect()
    }

    /// The same in deviations from the average place.
    fn deviations(&self, lines: &[Line], pace: f64, reach: i32) -> Vec<f32> {
        let mut places = self.answers(lines, pace, reach);
        let (mean, spread) = level(&places);
        for v in &mut places {
            *v = (*v - mean) / spread;
        }
        places
    }

    /// The best shift between `from` and `to`, how good it is, and how good the best rival is.
    fn best(&self, lines: &[Line], pace: f64, (from, to): (f64, f64)) -> (f64, f32, f32) {
        let reach = (from.abs().max(to.abs()).max(REACH_SECS) / self.hop) as i32;
        let places = self.deviations(lines, pace, reach);
        let index = |secs: f64| ((secs / self.hop).round() as i32 + reach).max(0) as usize;
        let (from, to) = (index(from), index(to).min(places.len() - 1));
        let top = (from..=to)
            .max_by(|&a, &b| places[a].total_cmp(&places[b]))
            .unwrap_or(from);
        let apart = (0.6 / self.hop) as usize;
        let rival = (from..=to)
            .filter(|i| i.abs_diff(top) > apart)
            .map(|i| places[i])
            .fold(f32::MIN, f32::max);
        ((top as i32 - reach) as f64 * self.hop, places[top], rival)
    }

    /// Where the text belongs in this recording, or None when the sound does not tell for sure.
    /// `made_for` is the length of the recording the text was timed to; `repaced` says that this one
    /// is a sped up or slowed down version of it; `told` are the places known from elsewhere.
    pub fn fit(
        &self,
        times: &[f64],
        made_for: Option<f64>,
        repaced: bool,
        told: &[(f64, f64)],
    ) -> Option<Fit> {
        let lines = Line::all(times);
        if lines.len() < MIN_LINES {
            return None;
        }
        // What the voice says clearly goes before what the lengths say.
        let (told, found) = (self.told(&lines, told), self.search(&lines, &[]));
        let known = told.first().map_or(0.0, |fit| fit.score + head(&told));
        if passes(&found, UNASKED) && found[0].score >= known {
            return found.first().copied();
        }
        if passes(&told, TOLD_SURE) {
            return told.first().copied();
        }
        let made_for = made_for.filter(|d| *d > 0.0);
        if let Some(ratio) = made_for
            .filter(|_| repaced)
            .map(|d| self.duration() / d)
            .filter(|r| (0.6..1.7).contains(r) && (r - 1.0).abs() > 0.02)
        {
            // The length gives the pace roughly, the lines give it exactly.
            let near = (-SLACK_SECS, SLACK_SECS);
            let score = |pace: f64| self.best(&lines, pace, near).1;
            let pace = (-10..=10)
                .map(|i| ratio * (1.0 + f64::from(i) * 0.001))
                .max_by(|a, b| score(*a).total_cmp(&score(*b)))
                .unwrap_or(ratio);
            // Some texts were already timed to this very version.
            let steps = (SLACK_SECS / self.hop) as i32;
            let heard = |pace| self.answers(&lines, pace, steps).into_iter().fold(f32::MIN, f32::max);
            if heard(1.0) - heard(pace) >= PACE_LEAD {
                return self.sure(&lines, 1.0, near, MIN_SCORE);
            }
            // Even a rough pace is far better than the wrong one.
            return Some(
                self.sure(&lines, pace, near, MIN_SCORE)
                    .unwrap_or(Fit { shift: 0.0, pace: ratio, score: 0.0 }),
            );
        }
        let ratio = made_for
            .map(|d| self.duration() / d)
            .filter(|r| (0.6..1.7).contains(r) && (r - 1.0).abs() > SAME_LENGTH);
        if let Some(fit) = ratio.and_then(|ratio| self.other_pace(&lines, ratio)) {
            return Some(fit);
        }
        // The text can start anywhere within what this recording has more or less.
        let (range, least) = match made_for.map(|d| self.duration() - d) {
            Some(extra) => (
                (
                    extra.clamp(-REACH_SECS, 0.0) - SLACK_SECS,
                    extra.clamp(0.0, 2.0 * REACH_SECS) + SLACK_SECS,
                ),
                MIN_SCORE,
            ),
            None => ((-REACH_SECS, REACH_SECS), MIN_BLIND_SCORE),
        };
        self.sure(&lines, 1.0, range, least).or_else(|| {
            ratio
                .filter(|r| (r - USUAL_PACE).abs() < 0.005)
                .map(|_| Fit { shift: 0.0, pace: USUAL_PACE, score: 0.0 })
        })
    }

    /// Where a text may belong, looked for far and at any pace, the best place first. `taps` are
    /// lines the listener has marked, as pairs of the line's own time and the moment it was heard:
    /// they leave one place or none. `told` are the paces and shifts that are known from elsewhere.
    pub fn places(&self, times: &[f64], taps: &[(f64, f64)], told: &[(f64, f64)]) -> Vec<Place> {
        let lines = Line::all(times);
        if lines.len() < MIN_LINES {
            return Vec::new();
        }
        let found = self.search(&lines, taps);
        if !taps.is_empty() {
            let enough = if taps.len() == 1 { ONE_TAP } else { TWO_TAPS };
            let fits = passes(&found, enough);
            return trusted(&found, enough, enough).filter(|_| fits).take(1).collect();
        }
        ranked(&lines, &self.told(&lines, told), &found)
    }

    /// The places that are known from elsewhere, put right by the voice, the best first.
    fn told(&self, lines: &[Line], told: &[(f64, f64)]) -> Vec<Fit> {
        let mut found: Vec<Fit> = (told.iter().copied())
            .chain([(1.0, 0.0)])
            .map(|(pace, shift)| {
                let near = (shift - TOLD_SECS, shift + TOLD_SECS);
                self.exact(lines, pace, near, TOLD_PACE_STEP)
            })
            .collect();
        found.sort_by(|a, b| b.score.total_cmp(&a.score));
        distinct(lines, found.into_iter(), |fit| (fit.pace, fit.shift))
    }

    /// The best of all paces and shifts, one after another. With `taps` only what goes through all
    /// of them is tried.
    fn search(&self, lines: &[Line], taps: &[(f64, f64)]) -> Vec<Fit> {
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
        let steps = ((WIDE_PACES.1 - WIDE_PACES.0) / PACE_STEP) as usize;
        let mut tries: Vec<Fit> = (0..=steps)
            .map(|i| WIDE_PACES.0 + i as f64 * PACE_STEP)
            // The pace of the text itself is tried exactly, not nearly.
            .filter(|pace| (pace - 1.0).abs() > PACE_STEP * 0.6)
            .chain([1.0])
            .filter_map(|pace| {
                let (score, shift) = self.top(lines, pace, reach(pace)?, FAR_COST);
                Some(Fit { shift, pace, score: score - cost(pace) })
            })
            .collect();
        tries.sort_by(|a, b| b.score.total_cmp(&a.score));
        // Between two steps of the pace the end of a long song is still a little off. How far the
        // place is does not count any more: it would pull the lines back.
        distinct(lines, tries.into_iter(), |fit| (fit.pace, fit.shift))
            .into_iter()
            .map(|Fit { shift, pace, score }| {
                let near = (shift - 0.6, shift + 0.6);
                Fit { score, ..self.exact(lines, pace, near, PACE_STEP / 6.0) }
            })
            .collect()
    }

    /// The best place at a pace that is nearly known. The pace of the text itself is not touched.
    fn exact(&self, lines: &[Line], pace: f64, near: (f64, f64), step: f64) -> Fit {
        (-6..=6)
            .filter(|i| pace != 1.0 || *i == 0)
            .map(|i| pace + f64::from(i) * step)
            .map(|pace| {
                let (score, shift) = self.top(lines, pace, near, 0.0);
                Fit { shift, pace, score }
            })
            .fold(Fit { shift: 0.0, pace, score: f32::MIN }, |a, b| if b.score > a.score { b } else { a })
    }

    /// The best shift at one pace. Lines that fall outside the recording speak against it.
    fn top(
        &self,
        lines: &[Line],
        pace: f64,
        (from, to): (f64, f64),
        far_cost: f32,
    ) -> (f32, f64) {
        let first = (from / self.hop).round() as i64;
        let count = ((to - from) / self.hop) as usize + 1;
        let (mut sums, mut weights) = (vec![0.0f32; count], vec![0.0f32; count]);
        let mut total = 0.0;
        for line in lines {
            let square = line.weight * line.weight;
            total += square;
            let at = (line.time * pace / self.hop).round() as i64 + first;
            let skip = (-at).clamp(0, count as i64) as usize;
            let rises = &self.rise[(at.max(0) as usize).min(self.rise.len())..];
            for ((sum, weight), rise) in
                (sums[skip..].iter_mut().zip(&mut weights[skip..])).zip(rises)
            {
                *sum += line.weight * rise.clamp(-1.5, 2.5);
                *weight += square;
            }
        }
        let score = |i: usize| {
            let secs = (first + i as i64) as f64 * self.hop;
            let far = far_cost * (secs.abs() - 5.0).max(0.0) as f32;
            sums[i] / weights[i].max(0.8 * total).sqrt() - far
        };
        let best = (0..count).max_by(|&a, &b| score(a).total_cmp(&score(b))).unwrap_or(0);
        (score(best), (first + best as i64) as f64 * self.hop)
    }

    /// The pace the lengths tell, when the lines sit clearly better at it than anywhere at their own.
    /// Uploads that run faster or slower rarely say so in the title.
    fn other_pace(&self, lines: &[Line], ratio: f64) -> Option<Fit> {
        let reach = (REACH_SECS / self.hop) as i32;
        let own = self.answers(lines, 1.0, reach);
        // One yardstick for both: another pace has another spread, and would win by that alone.
        let (mean, spread) = level(&own);
        let top = |places: &[f32]| (places.iter().fold(f32::MIN, |a, b| a.max(*b)) - mean) / spread;
        let near = (SLACK_SECS / self.hop) as i32;
        let (pace, score) = (-4..=4)
            .map(|i| ratio * (1.0 + f64::from(i) * 0.002))
            .map(|pace| (pace, top(&self.answers(lines, pace, near))))
            .fold((ratio, f32::MIN), |a, b| if b.1 > a.1 { b } else { a });
        if score < MIN_PACE_SCORE || score - top(&own) < PACE_LEAD {
            return None;
        }
        // Such uploads begin with the song; only a clear answer moves the start.
        let shift = (self.sure(lines, pace, (-SLACK_SECS, SLACK_SECS), MIN_SCORE))
            .map_or(0.0, |fit| fit.shift);
        Some(Fit { shift, pace, score })
    }

    fn sure(&self, lines: &[Line], pace: f64, range: (f64, f64), least: f32) -> Option<Fit> {
        let (shift, score, rival) = self.best(lines, pace, range);
        let clear = score >= least && score - rival >= CLEAR_LEAD;
        let same = |skip: usize| {
            let rest: Vec<Line> = (lines.iter().enumerate())
                .filter(|(i, _)| i % 3 != skip)
                .map(|(_, line)| *line)
                .collect();
            (self.best(&rest, pace, range).0 - shift).abs() < SAME_SPOT_SECS
        };
        (clear && (0..3).all(same)).then_some(Fit { shift, pace, score })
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

/// How far ahead of the others a place that is known from elsewhere starts.
fn head(told: &[Fit]) -> f32 {
    if passes(told, TOLD_SURE) {
        TOLD_SURE_HEAD
    } else {
        TOLD_HEAD
    }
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
fn ranked(lines: &[Line], told: &[Fit], found: &[Fit]) -> Vec<Place> {
    let mut places: Vec<(f32, Place)> = trusted(told, TOLD_SURE, TOLD_LIKELY)
        .map(|place| (place.score + head(told), place))
        .chain(trusted(found, SURE, LIKELY).map(|place| (place.score, place)))
        .collect();
    places.sort_by(|(a, _), (b, _)| b.total_cmp(a));
    let mut places = distinct(lines, places.into_iter().map(|(_, place)| place), |p| (p.pace, p.shift));
    for place in places.iter_mut().skip(1) {
        place.trust = Trust::Guess;
    }
    places
}

/// Leaves out what puts the lines where an earlier place has put them already.
fn distinct<T: Copy>(
    lines: &[Line],
    places: impl Iterator<Item = T>,
    at: impl Fn(&T) -> (f64, f64),
) -> Vec<T> {
    let ends = [lines[0].time, lines[lines.len() - 1].time];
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

#[derive(Clone, Copy)]
struct Line {
    time: f64,
    weight: f32,
}

impl Line {
    fn all(times: &[f64]) -> Vec<Self> {
        let mut before = f64::NEG_INFINITY;
        let mut lines = Vec::new();
        for &time in times {
            let pause = (time - before).min(6.0);
            before = time;
            // After a pause the voice comes in clearly; lines on each other's heels tell nothing.
            if pause >= 0.35 {
                let weight = 0.7 + 0.1 * pause as f32;
                lines.push(Self { time, weight });
            }
        }
        lines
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
        let fit = song(&starts, 117.4).fit(&times(), Some(110.0), false, &[]).unwrap();
        assert!((fit.shift - 7.4).abs() < 0.15 && fit.pace == 1.0, "{fit:?}");
    }

    #[test]
    fn finds_the_pace_of_a_sped_up_version() {
        let starts: Vec<f64> = times().iter().map(|t| t / 1.25).collect();
        let fit = song(&starts, 88.0).fit(&times(), Some(110.0), true, &[]).unwrap();
        let last = times()[23];
        let off = (last * fit.pace + fit.shift - last / 1.25).abs();
        assert!(off < 0.3 && fit.shift.abs() < 0.3, "{fit:?}");
    }

    #[test]
    fn leaves_a_text_that_was_timed_to_the_sped_up_version() {
        let fit = song(&times(), 110.0).fit(&times(), Some(137.5), true, &[]);
        assert!(fit.is_none_or(|fit| fit.pace == 1.0 && fit.shift.abs() < 0.15), "{fit:?}");
    }

    #[test]
    fn hears_a_faster_upload_that_does_not_say_so() {
        let starts: Vec<f64> = times().iter().map(|t| t * 0.96).collect();
        let fit = song(&starts, 105.6).fit(&times(), Some(110.0), false, &[]).unwrap();
        let off = |t: f64| (t * fit.pace + fit.shift - t * 0.96).abs();
        assert!(off(times()[0]) < 0.3 && off(times()[23]) < 0.3, "{fit:?}");
        // The same length for another reason: the end is cut, the pace is not touched.
        let cut = song(&times(), 105.6).fit(&times(), Some(110.0), false, &[]);
        assert!(cut.is_none_or(|fit| fit.pace == 1.0), "{cut:?}");
    }

    #[test]
    fn trusts_the_usual_pace_when_the_voice_is_not_heard() {
        let paced = Fit { shift: 0.0, pace: USUAL_PACE, score: 0.0 };
        assert_eq!(song(&[], 107.9).fit(&times(), Some(110.0), false, &[]), Some(paced));
        assert_eq!(song(&[], 106.0).fit(&times(), Some(110.0), false, &[]), None);
        // The voice is where the text puts it: the length does not matter.
        let fit = song(&times(), 107.9).fit(&times(), Some(110.0), false, &[]).unwrap();
        assert!(fit.pace == 1.0 && fit.shift.abs() < 0.15, "{fit:?}");
    }

    #[test]
    fn places_a_text_that_starts_far_away_at_another_pace() {
        let starts: Vec<f64> = times().iter().map(|t| t * 0.93 + 21.0).collect();
        let place = song(&starts, 130.0).places(&times(), &[], &[])[0];
        let off = |t: f64| (t * place.pace + place.shift - (t * 0.93 + 21.0)).abs();
        assert!(place.trust == Trust::Sure && off(times()[0]) < 0.3 && off(times()[23]) < 0.3, "{place:?}");
        // At its own pace the pace is left alone, not nearly alone.
        let starts: Vec<f64> = times().iter().map(|t| t - 3.5).collect();
        let place = song(&starts, 110.0).places(&times(), &[], &[])[0];
        assert!(place.pace == 1.0 && (place.shift + 3.5).abs() < 0.15, "{place:?}");
        assert!(song(&[], 110.0).places(&times(), &[], &[]).iter().all(|place| place.trust == Trust::Guess));
    }

    #[test]
    fn moves_a_text_without_being_asked() {
        // Cut far into the song and faster, and nothing says so.
        let starts: Vec<f64> = times().iter().map(|t| t * 0.93 + 21.0).collect();
        let fit = song(&starts, 130.0).fit(&times(), None, false, &[]).unwrap();
        assert!((fit.pace - 0.93).abs() < 0.003 && (fit.shift - 21.0).abs() < 0.3, "{fit:?}");
    }

    #[test]
    fn goes_through_the_lines_that_were_marked() {
        let starts: Vec<f64> = times().iter().map(|t| t * 1.05 + 40.0).collect();
        let swells = song(&starts, 170.0);
        let tap = |i: usize, off: f64| (times()[i], starts[i] + off);
        for taps in [vec![tap(2, 0.25)], vec![tap(2, 0.25), tap(15, -0.2)]] {
            let place = swells.places(&times(), &taps, &[])[0];
            let off = |i: usize| (times()[i] * place.pace + place.shift - starts[i]).abs();
            assert!(place.trust == Trust::Sure && off(0) < 0.3 && off(23) < 0.3, "{place:?}");
        }
        // Without help it is farther than anything that is looked at.
        assert!(swells.places(&times(), &[], &[]).iter().all(|place| place.shift < 31.0));
        // Marks that contradict each other lead nowhere.
        assert_eq!(swells.places(&times(), &[tap(2, 0.0), tap(3, 9.0)], &[]), []);
    }

    #[test]
    fn does_not_guess() {
        // A steady tone says nothing, and neither do a few lines.
        assert_eq!(song(&[], 110.0).fit(&times(), Some(110.0), false, &[]), None);
        assert_eq!(song(&times(), 110.0).fit(&times()[..5], Some(110.0), false, &[]), None);
    }
}
