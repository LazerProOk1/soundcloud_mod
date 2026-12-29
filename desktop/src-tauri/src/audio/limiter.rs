//! Holds the sum of everything that sounds under full scale. The equalizer, a volume above 100%
//! and two songs in one transition all reach past it, and the output would cut the tops off flat,
//! which is heard as a rasp on the bass.
//!
//! Works like the limiter of SoundCloud-Core (MIT): the sound is held back for a moment, so the
//! gain is already down when a peak arrives and never has to jump.

const CEILING: f32 = 1.0;
const LOOKAHEAD_SECS: f32 = 0.0015;
const HOLD_SECS: f32 = 0.015;
const RELEASE_SECS: f32 = 0.15;
/// So close to the goal the gain may as well be there.
const SNAP: f32 = 1e-3;

pub struct Limiter<S> {
    source: S,
    channels: usize,
    /// Frames of the look-ahead; the three buffers below are rings of this length.
    window: usize,
    frames: Vec<f32>,
    needed: Vec<f32>,
    gains: Vec<f32>,
    slot: usize,
    out: Vec<f32>,
    channel: usize,
    gain: f32,
    hold: usize,
    hold_frames: usize,
    release: f32,
    /// Frames since a peak was too high, and since the gain was below one. Nearly all music needs
    /// no gain, and then the rings are not looked through.
    calm: usize,
    settled: usize,
}

impl<S: Iterator<Item = f32>> Limiter<S> {
    pub fn new(source: S, channels: u16, rate: u32) -> Self {
        let channels = usize::from(channels);
        let rate = rate as f32;
        let window = (LOOKAHEAD_SECS * rate) as usize + 1;
        Self {
            source,
            channels,
            window,
            frames: vec![0.0; window * channels],
            needed: vec![1.0; window],
            gains: vec![1.0; window],
            slot: 0,
            out: vec![0.0; channels],
            channel: 0,
            gain: 1.0,
            hold: 0,
            hold_frames: (HOLD_SECS * rate) as usize,
            release: 1.0 - (-1.0 / (RELEASE_SECS * rate)).exp(),
            calm: window,
            settled: window,
        }
    }

    /// The next sample. A mixer without songs has none, that is silence.
    pub fn sample(&mut self) -> f32 {
        if self.channel == 0 {
            self.frame();
        }
        let sample = self.out[self.channel];
        self.channel = (self.channel + 1) % self.channels;
        sample
    }

    fn frame(&mut self) {
        let start = self.slot * self.channels;
        let mut peak = 0.0f32;
        for sample in &mut self.frames[start..start + self.channels] {
            *sample = self.source.next().unwrap_or(0.0);
            peak = peak.max(sample.abs());
        }
        let needed = if peak > CEILING { CEILING / peak } else { 1.0 };
        self.needed[self.slot] = needed;
        self.calm = if needed < 1.0 { 0 } else { self.calm + 1 };
        self.follow(if self.calm < self.window {
            self.needed.iter().copied().fold(1.0, f32::min)
        } else {
            1.0
        });
        self.gains[self.slot] = self.gain;
        self.settled = if self.gain < 1.0 { 0 } else { self.settled + 1 };
        // The mean over the look-ahead turns a step of the gain into a slope that ends at the peak.
        let gain = if self.settled < self.window {
            self.gains.iter().sum::<f32>() / self.window as f32
        } else {
            1.0
        };

        self.slot = (self.slot + 1) % self.window;
        let oldest = self.slot * self.channels;
        for (out, sample) in self.out.iter_mut().zip(&self.frames[oldest..]) {
            // The mean of rounded numbers may end a hair too high.
            *out = (sample * gain).clamp(-CEILING, CEILING);
        }
    }

    fn follow(&mut self, goal: f32) {
        if goal < self.gain {
            self.gain = goal;
            self.hold = self.hold_frames;
        } else if self.hold > 0 {
            self.hold -= 1;
        } else {
            self.gain += (goal - self.gain) * self.release;
            if goal - self.gain < SNAP {
                self.gain = goal;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;

    fn limited(input: Vec<f32>) -> Vec<f32> {
        let mut limiter = Limiter::new(input.clone().into_iter(), 2, RATE);
        (0..input.len()).map(|_| limiter.sample()).collect()
    }

    fn tone(level: f32) -> Vec<f32> {
        (0..RATE)
            .flat_map(|n| {
                let s = level * (std::f32::consts::TAU * 100.0 * n as f32 / RATE as f32).sin();
                [s, -s / 2.0]
            })
            .collect()
    }

    #[test]
    fn quiet_sound_only_comes_later() {
        let input = tone(0.9);
        let late = 2 * (LOOKAHEAD_SECS * RATE as f32) as usize;
        assert_eq!(limited(input.clone())[late..], input[..input.len() - late]);
    }

    #[test]
    fn a_loud_tone_is_turned_down_instead_of_cut() {
        let output = limited(tone(4.0));
        assert!(output.iter().all(|s| s.abs() <= 1.0));
        // Once settled the wave keeps its shape: neighbours on the top differ, the sides are even.
        let late = &output[output.len() / 2..];
        let flat = late.chunks(2).filter(|f| f[0].abs() == 1.0).count();
        assert!(flat < 2 * 60, "{flat} samples lie on the ceiling");
        assert!(late.chunks(2).all(|f| (f[0] + 2.0 * f[1]).abs() < 1e-5));
    }

    #[test]
    fn the_volume_returns_after_a_peak() {
        let mut input = tone(0.5);
        input[2_000] = 3.0;
        let output = limited(input.clone());
        let late = 2 * (LOOKAHEAD_SECS * RATE as f32) as usize;
        assert!(output.iter().all(|s| s.abs() <= 1.0));
        assert!((output[90_000 + late] - input[90_000]).abs() < 0.001);
    }
}
