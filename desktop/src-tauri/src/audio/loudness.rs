//! How loud a song is to the ear, by ITU-R BS.1770: the measure that streaming services level songs
//! with. Bass counts for less than the voice, and quiet places do not make a loud song seem quiet.

use biquad::{Biquad, Coefficients, DirectForm1, Type};
use rodio::Source;

/// What every song is brought to.
const TARGET_LUFS: f32 = -14.0;
const MAX_BOOST_DB: f32 = 9.0;
const MAX_CUT_DB: f32 = -12.0;
/// A quiet song is raised only as far as its highest peak allows.
const PEAK_CEILING: f32 = 0.95;
/// Anything below is silence.
const SILENCE_LUFS: f32 = -70.0;
/// Seconds of one step; a block of the standard is four of them.
const STEP_SECS: f32 = 0.1;
const BLOCK_STEPS: usize = 4;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Loudness {
    pub lufs: f32,
    pub peak: f32,
}

impl Loudness {
    pub const SILENT: Self = Self { lufs: SILENCE_LUFS, peak: 0.0 };

    /// What to multiply the song by.
    pub fn gain(self) -> f32 {
        if self.lufs <= SILENCE_LUFS {
            return 1.0;
        }
        let gain = from_db((TARGET_LUFS - self.lufs).clamp(MAX_CUT_DB, MAX_BOOST_DB));
        gain.min((PEAK_CEILING / self.peak).max(1.0))
    }
}

fn from_db(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

pub struct Meter {
    /// The head and the ear, one pair for each channel.
    filters: Vec<[DirectForm1<f64>; 2]>,
    channel: usize,
    step_samples: usize,
    samples: usize,
    sum: f64,
    /// Power of each step, all channels together.
    steps: Vec<f64>,
    peak: f32,
}

impl Meter {
    pub fn new(source: &impl Source) -> Self {
        let channels = usize::from(source.channels().get());
        let rate = source.sample_rate().get() as f32;
        let filter = |kind, hz: f64, q| {
            let of_highest = hz / (f64::from(rate) / 2.0);
            Coefficients::from_normalized_params(kind, of_highest, q).map(DirectForm1::new)
        };
        // The standard names the end of the shelf, 1682 Hz, and this library asks for its middle.
        let ear = || {
            let head = filter(Type::HighShelf(4.0), 1499.06, 0.7072).ok()?;
            Some([head, filter(Type::HighPass, 38.135, 0.5003).ok()?])
        };
        Self {
            filters: (0..channels).map_while(|_| ear()).collect(),
            channel: 0,
            step_samples: ((rate * STEP_SECS) as usize).max(1) * channels,
            samples: 0,
            sum: 0.0,
            steps: Vec::new(),
            peak: 0.0,
        }
    }

    pub fn hear(&mut self, sample: f32) {
        self.peak = self.peak.max(sample.abs());
        let Some([head, ear]) = self.filters.get_mut(self.channel) else {
            return;
        };
        let heard = ear.run(head.run(f64::from(sample)));
        self.channel = (self.channel + 1) % self.filters.len();
        self.sum += heard * heard;
        self.samples += 1;
        if self.samples == self.step_samples {
            // One channel sounds from both speakers.
            let speakers = self.filters.len().max(2);
            self.steps.push(self.sum / self.samples as f64 * speakers as f64);
            self.samples = 0;
            self.sum = 0.0;
        }
    }

    pub fn loudness(&self) -> Loudness {
        let blocks: Vec<f64> = self.steps.windows(BLOCK_STEPS).map(mean).collect();
        let above = |lufs: f32| -> Vec<f64> {
            blocks.iter().copied().filter(|power| to_lufs(*power) > lufs).collect()
        };
        let audible = above(SILENCE_LUFS);
        if audible.is_empty() {
            return Loudness::SILENT;
        }
        let music = above(SILENCE_LUFS.max(to_lufs(mean(&audible)) - 10.0));
        Loudness { lufs: to_lufs(mean(&music)), peak: self.peak }
    }
}

fn mean(powers: &[f64]) -> f64 {
    powers.iter().sum::<f64>() / powers.len() as f64
}

fn to_lufs(power: f64) -> f32 {
    (10.0 * power.log10() - 0.691) as f32
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;
    use std::num::{NonZeroU16, NonZeroU32};

    /// Tones of the given frequency and level (dBFS), one after another, in every channel.
    fn measured(channels: u16, rate: u32, tones: &[(f32, f32, f32)]) -> Loudness {
        let mut samples = Vec::new();
        for &(hz, db, secs) in tones {
            for i in 0..(rate as f32 * secs) as u32 {
                let turn = f64::from(i) * f64::from(hz) / f64::from(rate);
                let sample = (turn * std::f64::consts::TAU).sin() as f32 * from_db(db);
                samples.extend(std::iter::repeat_n(sample, usize::from(channels)));
            }
        }
        let source = SamplesBuffer::new(
            NonZeroU16::new(channels).unwrap(),
            NonZeroU32::new(rate).unwrap(),
            samples,
        );
        let mut meter = Meter::new(&source);
        source.for_each(|sample| meter.hear(sample));
        meter.loudness()
    }

    fn near(loudness: Loudness, lufs: f32) {
        assert!((loudness.lufs - lufs).abs() < 0.1, "{loudness:?} is not {lufs}");
    }

    #[test]
    fn the_test_tones_of_the_standard_are_measured_right() {
        for rate in [44_100, 48_000] {
            near(measured(2, rate, &[(1000.0, -23.0, 5.0)]), -23.0);
            // Quiet places are left out.
            let parts = [(1000.0, -36.0, 5.0), (1000.0, -23.0, 20.0), (1000.0, -36.0, 5.0)];
            near(measured(2, rate, &parts), -23.0);
        }
        near(measured(1, 48_000, &[(1000.0, -23.0, 5.0)]), -23.0);
    }

    #[test]
    fn a_song_is_brought_to_one_loudness_within_limits() {
        let gain_db = |lufs, peak| 20.0 * Loudness { lufs, peak }.gain().log10();
        assert!((gain_db(-9.0, 1.0) + 5.0).abs() < 0.01);
        assert!((gain_db(-20.0, 0.3) - 6.0).abs() < 0.01);
        // A higher peak leaves less room, and none at all changes nothing.
        assert!((gain_db(-20.0, 0.67) - 3.03).abs() < 0.05);
        assert_eq!(gain_db(-20.0, 1.0), 0.0);
        assert!((gain_db(-0.5, 1.0) - MAX_CUT_DB).abs() < 0.01);
        assert!((gain_db(-40.0, 0.01) - MAX_BOOST_DB).abs() < 0.01);
        assert_eq!(measured(2, 48_000, &[(1000.0, -90.0, 2.0)]).gain(), 1.0);
        assert_eq!(measured(2, 48_000, &[]).gain(), 1.0);
    }
}
