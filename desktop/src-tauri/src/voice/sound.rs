//! What the model is given instead of the sound: how loud each band of the voice is, every 10 ms.

use std::path::Path;
use std::sync::{Arc, OnceLock};

use rodio::Source;
use rustfft::{num_complex::Complex, FftPlanner};

use crate::audio::decode::{is_ogg_opus, seekable_decoder, OpusSource};

/// The model was taught on sound of this rate.
pub const RATE: usize = 16_000;
/// Samples from one row of bands to the next.
pub const HOP: usize = 160;
const FRAME: usize = 320;
pub const BANDS: usize = 64;
/// How many waves of the filter stand on each side of a sample.
const WAVES: f64 = 16.0;

/// A whole song, mixed to one channel at the rate of the model. Goes through the decoder of the
/// player, so a moment here is the same moment there.
pub fn read(path: &Path) -> Result<Vec<f32>, String> {
    let bytes: Arc<[u8]> = std::fs::read(path).map_err(|e| e.to_string())?.into();
    let opus = |bytes| OpusSource::new(bytes).map_err(|e| format!("decode: {e}"));
    if is_ogg_opus(&bytes) {
        return Ok(mix(opus(bytes)?));
    }
    match seekable_decoder(&bytes) {
        Ok(source) => Ok(mix(source)),
        Err(_) => Ok(mix(opus(bytes)?)),
    }
}

fn mix<S: Source<Item = f32>>(source: S) -> Vec<f32> {
    let channels = (source.channels().get() as usize).max(1);
    let rate = source.sample_rate().get() as usize;
    let mut mono = Vec::new();
    let (mut sum, mut n) = (0.0f32, 0);
    for sample in source {
        sum += sample;
        n += 1;
        if n == channels {
            mono.push(sum / channels as f32);
            (sum, n) = (0.0, 0);
        }
    }
    resample(&mono, rate)
}

/// Changes the rate through a windowed sinc: what the new rate cannot hold is cut off, or it would
/// come back as a hiss over the voice.
fn resample(sound: &[f32], rate: usize) -> Vec<f32> {
    if rate == RATE || sound.is_empty() {
        return sound.to_vec();
    }
    let (mut a, mut b) = (rate, RATE);
    while b != 0 {
        (a, b) = (b, a % b);
    }
    let (up, down) = (RATE / a, rate / a);
    let cut = (RATE as f64 / rate as f64).min(1.0) * 0.95;
    let side = (WAVES / cut).ceil() as usize;
    // One set of weights for every place a new sample can take between two old ones.
    let weights: Vec<f32> = (0..up)
        .flat_map(|phase| {
            let row: Vec<f64> = (0..2 * side)
                .map(|k| {
                    let x = k as f64 - (side - 1) as f64 - phase as f64 / up as f64;
                    let angle = std::f64::consts::PI * x;
                    let sinc = if x == 0.0 { 1.0 } else { (angle * cut).sin() / (angle * cut) };
                    let fade = (angle / (2.0 * side as f64)).cos().max(0.0);
                    sinc * fade * fade
                })
                .collect();
            let sum: f64 = row.iter().sum();
            row.into_iter().map(move |w| (w / sum) as f32)
        })
        .collect();
    let padded: Vec<f32> = std::iter::repeat_n(0.0, side - 1)
        .chain(sound.iter().copied())
        .chain(std::iter::repeat_n(0.0, side + 1))
        .collect();
    (0..sound.len() * up / down)
        .map(|n| {
            let (at, phase) = (n * down / up, n * down % up);
            let row = &weights[phase * 2 * side..][..2 * side];
            row.iter().zip(&padded[at..]).map(|(w, x)| w * x).sum()
        })
        .collect()
}

/// The part of each frequency that belongs to each band, on the mel scale.
fn filters() -> &'static [[f32; BANDS]] {
    static FILTERS: OnceLock<Vec<[f32; BANDS]>> = OnceLock::new();
    FILTERS.get_or_init(|| {
        let top = 2595.0 * (1.0 + (RATE / 2) as f64 / 700.0).log10();
        let edge = |i: usize| {
            700.0 * (10f64.powf(top * i as f64 / (BANDS + 1) as f64 / 2595.0) - 1.0)
        };
        (0..=FRAME / 2)
            .map(|bin| {
                let hz = (bin * RATE) as f64 / FRAME as f64;
                std::array::from_fn(|band| {
                    let (low, middle, high) = (edge(band), edge(band + 1), edge(band + 2));
                    let (up, down) = ((hz - low) / (middle - low), (high - hz) / (high - middle));
                    up.min(down).max(0.0) as f32
                })
            })
            .collect()
    })
}

/// Loudness of every band in every row, band after band, and the number of rows.
pub fn bands(sound: &[f32]) -> (Vec<f32>, usize) {
    if sound.len() < FRAME {
        return (Vec::new(), 0);
    }
    let rows = (sound.len() - FRAME) / HOP + 1;
    let fft = FftPlanner::<f32>::new().plan_fft_forward(FRAME);
    let window: Vec<f32> = (0..FRAME)
        .map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / FRAME as f32).cos())
        .collect();
    let mut out = vec![0.0; rows * BANDS];
    let mut held = vec![Complex::default(); FRAME];
    for row in 0..rows {
        let part = &sound[row * HOP..][..FRAME];
        for ((slot, &x), w) in held.iter_mut().zip(part).zip(&window) {
            *slot = Complex::new(x * w, 0.0);
        }
        fft.process(&mut held);
        let mut power = [0.0f32; BANDS];
        for (value, filter) in held.iter().zip(filters()) {
            let loud = value.norm_sqr();
            for (sum, share) in power.iter_mut().zip(filter) {
                *sum += loud * share;
            }
        }
        for (band, value) in power.iter().enumerate() {
            out[band * rows + row] = value.clamp(1e-9, 1e9).ln();
        }
    }
    (out, rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(hz: f64, rate: usize, secs: f64) -> Vec<f32> {
        (0..(rate as f64 * secs) as usize)
            .map(|i| (std::f64::consts::TAU * hz * i as f64 / rate as f64).sin() as f32)
            .collect()
    }

    #[test]
    fn a_new_rate_keeps_the_voice_and_drops_what_it_cannot_hold() {
        for rate in [44_100, 48_000, 22_050] {
            let kept = resample(&tone(1000.0, rate, 1.0), rate);
            let same = tone(1000.0, RATE, 1.0);
            assert!(kept.len().abs_diff(RATE) <= 1);
            let worst = (1000..15_000).map(|i| (kept[i] - same[i]).abs()).fold(0.0, f32::max);
            assert!(worst < 0.01, "{rate}: {worst}");
        }
        let lost = resample(&tone(12_000.0, 44_100, 1.0), 44_100);
        assert!(lost[1000..15_000].iter().all(|x| x.abs() < 0.01));
    }

    #[test]
    fn a_tone_is_loudest_in_its_own_band() {
        let (out, rows) = bands(&tone(1000.0, RATE, 0.5));
        assert_eq!((rows, out.len()), (49, 49 * BANDS));
        let loudest = (0..BANDS).max_by(|&a, &b| out[a * rows].total_cmp(&out[b * rows]));
        // 1000 Hz lies at 1000 mel of 2840, and 65 steps make the whole scale.
        assert!(loudest.is_some_and(|band| band.abs_diff(22) <= 1), "{loudest:?}");
        assert_eq!(bands(&[0.0; 100]).1, 0);
    }
}
