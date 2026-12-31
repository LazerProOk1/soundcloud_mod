use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use biquad::{Biquad, Coefficients, DirectForm1, Type, Q_BUTTERWORTH_F64};
use rodio::source::SeekError;
use rodio::Source;

use crate::audio::types::{ChannelCount, EqParams, SampleRate, EQ_BANDS, EQ_FREQS, EQ_Q};

/// How loud one song is played. The whole of it may be measured only after it has begun, so the value
/// can change while it sounds.
#[derive(Clone)]
pub struct SongGain {
    /// The song it was found for.
    pub key: Option<String>,
    value: Arc<AtomicU32>,
}

impl SongGain {
    pub fn new(key: Option<String>, gain: f32) -> Self {
        Self { key, value: Arc::new(AtomicU32::new(gain.to_bits())) }
    }

    pub fn get(&self) -> f32 {
        f32::from_bits(self.value.load(Ordering::Relaxed))
    }

    pub fn set(&self, gain: f32) {
        self.value.store(gain.to_bits(), Ordering::Relaxed);
    }
}

impl Default for SongGain {
    fn default() -> Self {
        Self::new(None, 1.0)
    }
}

/// A new gain is all but reached after three times as long: too slow to be heard as a step.
const GLIDE_SECS: f32 = 1.0;

pub struct GainSource<S: Source<Item = f32>> {
    source: S,
    goal: SongGain,
    gain: f32,
    /// Part of the way to the goal that one sample goes.
    pace: f32,
}

impl<S: Source<Item = f32>> GainSource<S> {
    pub fn new(source: S, goal: SongGain) -> Self {
        let per_second = source.sample_rate().get() as f32 * f32::from(source.channels().get());
        let pace = 1.0 - (-1.0 / (per_second * GLIDE_SECS)).exp();
        Self { source, gain: goal.get(), goal, pace }
    }

    /// Goes on from the loudness of the song before: one step between two songs that are one piece
    /// of music would be heard.
    pub fn after(mut self, gain: Option<f32>) -> Self {
        self.gain = gain.unwrap_or(self.gain);
        self
    }
}

impl<S: Source<Item = f32>> Iterator for GainSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        self.gain += (self.goal.get() - self.gain) * self.pace;
        self.source.next().map(|sample| sample * self.gain)
    }
}

impl<S: Source<Item = f32>> Source for GainSource<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.source.current_span_len()
    }

    fn channels(&self) -> ChannelCount {
        self.source.channels()
    }

    fn sample_rate(&self) -> SampleRate {
        self.source.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.source.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.source.try_seek(pos)
    }
}

/// The filters of one song, with the last samples that went through them.
#[derive(Clone, Copy)]
pub struct Filters {
    left: [DirectForm1<f64>; EQ_BANDS],
    right: [DirectForm1<f64>; EQ_BANDS],
    gains: [f64; EQ_BANDS],
}

pub struct EqSource<S: Source<Item = f32>> {
    source: S,
    params: Arc<RwLock<EqParams>>,
    filters: Filters,
    /// Takes the filters of the song before with its first sample.
    follows: bool,
    channels: ChannelCount,
    sample_rate: SampleRate,
    current_channel: u16,
    cached_enabled: bool,
}

impl<S: Source<Item = f32>> EqSource<S> {
    pub fn new(source: S, params: Arc<RwLock<EqParams>>) -> Self {
        let sample_rate = source.sample_rate();
        let channels = source.channels();
        // A flat band is an identity filter, independent of sample rate. Do not
        // design a filter for a frequency the current track cannot represent.
        let make_filters = || {
            std::array::from_fn(|_| {
                DirectForm1::new(Coefficients {
                    a1: 0.0,
                    a2: 0.0,
                    b0: 1.0,
                    b1: 0.0,
                    b2: 0.0,
                })
            })
        };

        Self {
            source,
            params,
            filters: Filters {
                left: make_filters(),
                right: make_filters(),
                gains: [0.0; EQ_BANDS],
            },
            follows: false,
            channels,
            sample_rate,
            current_channel: 0,
            cached_enabled: false,
        }
    }

    /// `follows`: the song begins on the sample after the last one of another. Filters that start anew
    /// there are heard as a click.
    pub fn following(mut self, follows: bool) -> Self {
        self.follows = follows;
        self
    }

    fn take_over(&mut self) {
        self.follows = false;
        if let Ok(params) = self.params.try_read() {
            if let Some(filters) = params.left.lock().unwrap().take() {
                self.filters = filters;
                self.cached_enabled = true;
            }
        }
    }

    fn leave(&self) {
        if let Ok(params) = self.params.try_read() {
            *params.left.lock().unwrap() = self.cached_enabled.then_some(self.filters);
        }
    }

    fn update_coefficients(&mut self, gains: &[f64; EQ_BANDS]) {
        let highest = f64::from(self.sample_rate.get()) / 2.0;
        for i in 0..EQ_BANDS {
            if EQ_FREQS[i] >= highest
                || (gains[i] - self.filters.gains[i]).abs() < 0.01
            {
                continue;
            }

            let filter_type = if i == 0 {
                Type::LowShelf(gains[i])
            } else if i == EQ_BANDS - 1 {
                Type::HighShelf(gains[i])
            } else {
                Type::PeakingEQ(gains[i])
            };
            let q = if i == 0 || i == EQ_BANDS - 1 {
                Q_BUTTERWORTH_F64
            } else {
                EQ_Q
            };

            // `from_params` of this library puts a filter at a quarter of the frequency asked for.
            if let Ok(coeffs) =
                Coefficients::<f64>::from_normalized_params(filter_type, EQ_FREQS[i] / highest, q)
            {
                // Only the numbers change: a filter that starts anew is heard as a click.
                self.filters.left[i].update_coefficients(coeffs);
                self.filters.right[i].update_coefficients(coeffs);
            }
        }

        self.filters.gains = *gains;
    }
}

impl<S: Source<Item = f32>> Iterator for EqSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.follows {
            self.take_over();
        }
        let Some(sample) = self.source.next() else {
            self.leave();
            return None;
        };
        let ch = self.current_channel;
        self.current_channel = (ch + 1) % self.channels.get();

        let snapshot = self.params.try_read().ok().map(|p| (p.enabled, p.gains));
        if let Some((enabled, gains)) = snapshot {
            if enabled != self.cached_enabled || gains != self.filters.gains {
                if enabled {
                    self.update_coefficients(&gains);
                }
                self.cached_enabled = enabled;
            }
        }

        if !self.cached_enabled {
            return Some(sample);
        }

        let mut out = sample as f64;
        let filters = if ch == 0 {
            &mut self.filters.left
        } else {
            &mut self.filters.right
        };
        for filter in filters.iter_mut() {
            out = Biquad::run(filter, out);
        }

        Some(out as f32)
    }
}

impl<S: Source<Item = f32>> Source for EqSource<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.source.current_span_len()
    }

    fn channels(&self) -> ChannelCount {
        self.channels
    }

    fn sample_rate(&self) -> SampleRate {
        self.sample_rate
    }

    fn total_duration(&self) -> Option<Duration> {
        self.source.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.source.try_seek(pos)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;
    use std::num::NonZero;

    /// The whole song is measured while it already plays.
    #[test]
    fn a_new_gain_is_reached_without_a_step() {
        let ones = SamplesBuffer::new(
            NonZero::new(2).unwrap(),
            NonZero::new(48_000).unwrap(),
            vec![1.0; 48_000 * 2 * 6],
        );
        let gain = SongGain::new(None, 1.0);
        let mut song = GainSource::new(ones, gain.clone());
        assert!(song.by_ref().take(48_000).all(|s| s == 1.0));
        gain.set(0.5);
        let heard: Vec<f32> = song.collect();
        assert!(heard.windows(2).all(|two| two[1] <= two[0] && two[0] - two[1] < 1e-4));
        assert!((heard[48_000 * 2 * 4] - 0.5).abs() < 0.02, "{}", heard[48_000 * 2 * 4]);
    }

    #[test]
    fn unavailable_bands_do_not_reject_or_change_low_rate_audio() {
        let input = vec![0.25, -0.5, 0.125, 0.0];
        let source = rodio::buffer::SamplesBuffer::new(
            NonZero::new(1).unwrap(),
            NonZero::new(8_000).unwrap(),
            input.clone(),
        );
        let mut settings = EqParams {
            enabled: true,
            ..EqParams::default()
        };
        for (freq, gain) in EQ_FREQS.iter().zip(settings.gains.iter_mut()) {
            if *freq >= 4_000.0 {
                *gain = 12.0;
            }
        }
        let output: Vec<_> = EqSource::new(source, Arc::new(RwLock::new(settings))).collect();
        assert_eq!(output, input);
    }
    #[test]
    fn a_band_lifts_the_frequency_it_is_named_after() {
        let rate = 44_100;
        for band in 0..EQ_BANDS {
            let mut settings = EqParams {
                enabled: true,
                ..EqParams::default()
            };
            settings.gains[band] = 12.0;
            let settings = Arc::new(RwLock::new(settings));
            let lift = |hz: f64| {
                let input: Vec<f32> = (0..rate)
                    .map(|n| {
                        let turn = std::f64::consts::TAU * hz * f64::from(n) / f64::from(rate);
                        0.1 * turn.sin() as f32
                    })
                    .collect();
                let source = rodio::buffer::SamplesBuffer::new(
                    NonZero::new(1).unwrap(),
                    NonZero::new(rate).unwrap(),
                    input.clone(),
                );
                let output: Vec<f32> = EqSource::new(source, Arc::clone(&settings)).collect();
                let power = |samples: &[f32]| samples[samples.len() / 2..].iter().map(|s| s * s).sum::<f32>();
                10.0 * (power(&output) / power(&input)).log10()
            };
            // The outer bands are shelves: half of the gain at the corner, the rest beyond it.
            let shelf = band == 0 || band == EQ_BANDS - 1;
            let there = lift(EQ_FREQS[band]);
            assert!((there - if shelf { 6.0 } else { 12.0 }).abs() < 0.2, "{band}: {there} dB");
            let away = lift(if band == 0 { 125.0 } else { EQ_FREQS[band] / 4.0 });
            assert!(away.abs() < 1.0, "{band}: {away} dB far from it");
        }
    }

    /// Two songs of an album that are one piece of music sound like one.
    #[test]
    fn a_song_that_follows_goes_on_with_the_filters_of_the_last_one() {
        let part = |from: usize, to: usize| {
            let tone = |n| (std::f64::consts::TAU * 55.0 * n as f64 / 48_000.0).sin() as f32;
            rodio::buffer::SamplesBuffer::new(
                NonZero::new(1).unwrap(),
                NonZero::new(48_000).unwrap(),
                (from..to).map(tone).collect::<Vec<_>>(),
            )
        };
        let mut settings = EqParams { enabled: true, ..EqParams::default() };
        settings.gains[1] = 9.0;
        let settings = Arc::new(RwLock::new(settings));
        let whole: Vec<f32> = EqSource::new(part(0, 20_000), settings.clone()).collect();
        let first = EqSource::new(part(0, 7_001), settings.clone());
        let second = EqSource::new(part(7_001, 20_000), settings.clone()).following(true);
        assert_eq!(first.chain(second).collect::<Vec<f32>>(), whole);
        // One that is chosen by hand begins from silence.
        let alone = EqSource::new(part(0, 20_000), settings).collect::<Vec<f32>>();
        assert_eq!(alone, whole);
    }

    /// Every new filter began in silence, and that was a click for each step of a dragged band.
    #[test]
    fn a_dragged_band_does_not_click() {
        let rate = 48_000;
        let settings = Arc::new(RwLock::new(EqParams {
            enabled: true,
            ..EqParams::default()
        }));
        let tone = |n: usize| (std::f64::consts::TAU * 55.0 * n as f64 / f64::from(rate)).sin();
        let input: Vec<f32> = (0..rate as usize).map(|n| 0.2 * tone(n) as f32).collect();
        let source = rodio::buffer::SamplesBuffer::new(
            NonZero::new(1).unwrap(),
            NonZero::new(rate).unwrap(),
            input,
        );
        let mut equalizer = EqSource::new(source, Arc::clone(&settings));
        let mut output = Vec::new();
        for step in 0..60 {
            settings.write().unwrap().gains[1] = f64::from(step) * 0.2;
            output.extend(equalizer.by_ref().take(rate as usize / 60));
        }
        let sharpest = |samples: &[f32]| {
            let bends = samples.windows(3).map(|s| (s[0] - 2.0 * s[1] + s[2]).abs());
            bends.fold(0.0, f32::max)
        };
        let settled = sharpest(&output[output.len() - 500..]);
        let moving = sharpest(&output[1_000..]);
        assert!(moving < 4.0 * settled, "{moving} against {settled}");
    }
}
