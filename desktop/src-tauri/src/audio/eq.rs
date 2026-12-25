use std::sync::{Arc, RwLock};
use std::time::Duration;

use biquad::{Biquad, Coefficients, DirectForm1, Type, Q_BUTTERWORTH_F64};
use rodio::source::SeekError;
use rodio::Source;

use crate::audio::types::{ChannelCount, EqParams, SampleRate, EQ_BANDS, EQ_FREQS, EQ_Q};

pub struct GainSource<S: Source<Item = f32>> {
    source: S,
    gain: f32,
}

impl<S: Source<Item = f32>> GainSource<S> {
    pub fn new(source: S, gain: f32) -> Self {
        Self { source, gain }
    }
}

impl<S: Source<Item = f32>> Iterator for GainSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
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

pub struct EqSource<S: Source<Item = f32>> {
    source: S,
    params: Arc<RwLock<EqParams>>,
    filters_l: [DirectForm1<f64>; EQ_BANDS],
    filters_r: [DirectForm1<f64>; EQ_BANDS],
    channels: ChannelCount,
    sample_rate: SampleRate,
    current_channel: u16,
    cached_gains: [f64; EQ_BANDS],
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
            filters_l: make_filters(),
            filters_r: make_filters(),
            channels,
            sample_rate,
            current_channel: 0,
            cached_gains: [0.0; EQ_BANDS],
            cached_enabled: false,
        }
    }

    fn update_coefficients(&mut self, gains: &[f64; EQ_BANDS]) {
        let highest = f64::from(self.sample_rate.get()) / 2.0;
        for i in 0..EQ_BANDS {
            if EQ_FREQS[i] >= highest
                || (gains[i] - self.cached_gains[i]).abs() < 0.01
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
                self.filters_l[i] = DirectForm1::<f64>::new(coeffs);
                self.filters_r[i] = DirectForm1::<f64>::new(coeffs);
            }
        }

        self.cached_gains = *gains;
    }
}

impl<S: Source<Item = f32>> Iterator for EqSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.source.next()?;
        let ch = self.current_channel;
        self.current_channel = (ch + 1) % self.channels.get();

        let snapshot = self.params.try_read().ok().map(|p| (p.enabled, p.gains));
        if let Some((enabled, gains)) = snapshot {
            if enabled != self.cached_enabled || gains != self.cached_gains {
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
            &mut self.filters_l
        } else {
            &mut self.filters_r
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
    use std::num::NonZero;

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
}
