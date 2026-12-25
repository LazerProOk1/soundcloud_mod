//! Brings a song to the sample rate of the output. Nearly all music here has 44.1 kHz and nearly
//! all outputs run at 48; the mixer of rodio draws a straight line between two samples, which
//! dulls the highs and puts false tones 20 dB under them. The same happens at any other speed.
//!
//! A windowed sinc over 64 samples, the filter of SoundCloud-Core (MIT).

use std::f64::consts::PI;
use std::sync::Arc;
use std::time::Duration;

use rodio::source::SeekError;
use rodio::Source;

use crate::audio::types::{ChannelCount, SampleRate};

const HALF: usize = 32;
const TAPS: usize = HALF * 2;
/// Places between two samples the filter is worked out for; in between it is blended.
const PHASES: usize = 256;
const KAISER_BETA: f64 = 10.5;
/// Share of the band that is kept: up to 20.8 kHz of a song with 44.1.
const PASSBAND: f64 = 0.945;
/// So many samples at most until the source is asked again what it is like.
const SPAN: usize = 32_768;

type Filter = [[f32; TAPS]];

pub struct Resampler<S> {
    source: S,
    channels: ChannelCount,
    rate: SampleRate,
    /// Channels of the source and how many samples of this kind are still to come.
    from_channels: usize,
    left: usize,
    /// Frames of the source for one of the output, and the filter for this step.
    step: f64,
    cutoff: u32,
    filter: Arc<Filter>,
    /// The last frames, one ring for each channel, written twice so that a window never wraps.
    past: Vec<[f32; TAPS * 2]>,
    at: usize,
    /// Where between the two middle frames the output is.
    phase: f64,
    /// Frames still in the filter after the source has ended.
    tail: usize,
    out: Vec<f32>,
    channel: usize,
}

impl<S: Source<Item = f32>> Resampler<S> {
    pub fn new(source: S, channels: ChannelCount, rate: SampleRate) -> Self {
        let outputs = usize::from(channels.get());
        Self {
            source,
            channels,
            rate,
            from_channels: 1,
            left: 0,
            step: 1.0,
            cutoff: 0,
            filter: Arc::new([]),
            past: vec![[0.0; TAPS * 2]; outputs],
            at: 0,
            phase: 1.0,
            tail: HALF,
            out: vec![0.0; outputs],
            channel: 0,
        }
    }

    fn look_at_source(&mut self) {
        self.from_channels = usize::from(self.source.channels().get());
        self.left = self.source.current_span_len().map_or(SPAN, |len| len.min(SPAN));
        self.step = f64::from(self.source.sample_rate().get()) / f64::from(self.rate.get());
        // In steps, or moving the speed would work out a filter for every value on the way.
        let cutoff = (200.0 * PASSBAND / self.step.max(1.0)).round() as u32;
        if cutoff != self.cutoff {
            self.cutoff = cutoff;
            self.filter = design(f64::from(cutoff) / 200.0);
        }
    }

    /// Moves the window on by one frame. False once the source and the filter are empty.
    fn take(&mut self) -> bool {
        if self.left == 0 {
            self.look_at_source();
        }
        let first = self.source.next();
        if first.is_none() {
            if self.tail == 0 {
                return false;
            }
            self.tail -= 1;
        }
        let mut sample = first.unwrap_or(0.0);
        let mono = self.from_channels == 1;
        for channel in 0..self.from_channels.max(self.past.len()) {
            // One channel goes to both sides, more than the output has are left out.
            if channel > 0 && !(mono && channel == 1) {
                sample = if channel < self.from_channels && first.is_some() {
                    self.source.next().unwrap_or(0.0)
                } else {
                    0.0
                };
            }
            if let Some(past) = self.past.get_mut(channel) {
                past[self.at] = sample;
                past[self.at + TAPS] = sample;
            }
        }
        self.at = (self.at + 1) % TAPS;
        self.left = self.left.saturating_sub(self.from_channels);
        true
    }

    fn frame(&mut self) -> bool {
        while self.phase >= 1.0 {
            if !self.take() {
                return false;
            }
            self.phase -= 1.0;
        }
        let untouched = self.step == 1.0 && self.phase == 0.0;
        for (out, past) in self.out.iter_mut().zip(&self.past) {
            let window: &[f32; TAPS] = past[self.at..self.at + TAPS].try_into().unwrap();
            *out = if untouched {
                window[HALF - 1]
            } else {
                blend(&self.filter, window, self.phase)
            };
        }
        self.phase += self.step;
        true
    }
}

impl<S: Source<Item = f32>> Iterator for Resampler<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.channel == 0 && !self.frame() {
            return None;
        }
        let sample = self.out[self.channel];
        self.channel = (self.channel + 1) % self.out.len();
        Some(sample)
    }
}

impl<S: Source<Item = f32>> Source for Resampler<S> {
    fn current_span_len(&self) -> Option<usize> {
        None
    }

    fn channels(&self) -> ChannelCount {
        self.channels
    }

    fn sample_rate(&self) -> SampleRate {
        self.rate
    }

    fn total_duration(&self) -> Option<Duration> {
        self.source.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.source.try_seek(pos)
    }
}

fn blend(filter: &Filter, window: &[f32; TAPS], phase: f64) -> f32 {
    let place = phase * PHASES as f64;
    let row = (place as usize).min(PHASES - 1);
    let share = (place - row as f64) as f32;
    // Eight sums side by side, so that the compiler can use the wide registers.
    let mut sums = [0.0f32; 8];
    let [samples, here, next] = [window, &filter[row], &filter[row + 1]].map(|s| s.as_chunks::<8>().0);
    for ((samples, here), next) in samples.iter().zip(here).zip(next) {
        for lane in 0..8 {
            sums[lane] += samples[lane] * (here[lane] + (next[lane] - here[lane]) * share);
        }
    }
    sums.iter().sum()
}

/// The filter for every place between two samples. `cutoff` is the share of the band it lets by.
fn design(cutoff: f64) -> Arc<Filter> {
    (0..=PHASES)
        .map(|place| {
            let between = place as f64 / PHASES as f64;
            let row: [f64; TAPS] = std::array::from_fn(|i| {
                let t = i as f64 - (HALF - 1) as f64 - between;
                let r = t / HALF as f64;
                let window = bessel(KAISER_BETA * (1.0 - r * r).max(0.0).sqrt());
                let sinc = if t.abs() < 1e-12 {
                    cutoff
                } else {
                    (PI * cutoff * t).sin() / (PI * t)
                };
                sinc * window
            });
            let sum: f64 = row.iter().sum();
            row.map(|weight| (weight / sum) as f32)
        })
        .collect()
}

/// Modified Bessel function of order zero, the shape of the Kaiser window.
fn bessel(x: f64) -> f64 {
    let mut term = 1.0;
    let mut sum = 1.0;
    for k in 1..40 {
        term *= (x / 2.0 / f64::from(k)).powi(2);
        sum += term;
    }
    sum
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;

    fn count(channels: u16) -> ChannelCount {
        ChannelCount::new(channels).unwrap()
    }

    fn rate(hz: u32) -> SampleRate {
        SampleRate::new(hz).unwrap()
    }

    /// Level of a tone after the change of the rate, and of all that was not in it, in dB.
    fn tone(hz: f64, from: u32, to: u32) -> (f64, f64) {
        let input: Vec<f32> = (0..from)
            .map(|n| (std::f64::consts::TAU * hz * f64::from(n) / f64::from(from)).sin() as f32)
            .collect();
        let source = SamplesBuffer::new(count(1), rate(from), input);
        let output: Vec<f64> = Resampler::new(source, count(1), rate(to))
            .skip(to as usize / 4)
            .take(to as usize / 2)
            .map(f64::from)
            .collect();
        let turn = |i: usize| std::f64::consts::TAU * hz / f64::from(to) * i as f64;
        let half = output.len() as f64 / 2.0;
        let along = |wave: fn(f64) -> f64| {
            let sum: f64 = output
                .iter()
                .enumerate()
                .map(|(i, s)| s * wave(turn(i)))
                .sum();
            sum / half
        };
        let (cos, sin) = (along(f64::cos), along(f64::sin));
        let kept = cos * cos + sin * sin;
        let rest: f64 = output
            .iter()
            .enumerate()
            .map(|(i, s)| (s - cos * turn(i).cos() - sin * turn(i).sin()).powi(2))
            .sum();
        (10.0 * kept.log10(), 10.0 * (rest / half / kept).log10())
    }

    #[test]
    fn tones_stay_clean_and_as_loud_as_they_were() {
        for (from, to) in [(44_100, 48_000), (48_000, 44_100), (50_715, 48_000)] {
            for hz in [1_000.0, 10_000.0, 15_000.0] {
                let (level, dirt) = tone(hz, from, to);
                assert!(level.abs() < 0.05, "{hz} Hz, {from} to {to}: {level} dB");
                assert!(dirt < -80.0, "{hz} Hz, {from} to {to}: {dirt} dB of dirt");
            }
        }
    }

    #[test]
    fn a_song_of_the_same_rate_is_not_touched() {
        let input: Vec<f32> = (0..2_000).map(|n| (n % 97) as f32 / 97.0).collect();
        let source = SamplesBuffer::new(count(2), rate(48_000), input.clone());
        let output: Vec<f32> = Resampler::new(source, count(2), rate(48_000)).collect();
        assert_eq!(output[2 * HALF..], input);
    }

    #[test]
    fn channels_fit_the_output() {
        let play = |from: u16, to: u16| -> Vec<f32> {
            let frame: Vec<f32> = (1..=from).map(f32::from).collect();
            let source = SamplesBuffer::new(count(from), rate(48_000), frame.repeat(100));
            Resampler::new(source, count(to), rate(48_000))
                .skip(50 * usize::from(to))
                .take(usize::from(to))
                .collect()
        };
        assert_eq!(play(1, 2), [1.0, 1.0]);
        assert_eq!(play(1, 4), [1.0, 1.0, 0.0, 0.0]);
        assert_eq!(play(2, 4), [1.0, 2.0, 0.0, 0.0]);
        assert_eq!(play(6, 2), [1.0, 2.0]);
        assert_eq!(play(2, 1), [1.0]);
    }
}
