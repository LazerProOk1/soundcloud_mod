//! Where all songs come together. Takes the place of rodio's own mixer, which converts sample
//! rates roughly and lets the sum go past full scale.

use rodio::mixer::MixerSource;
use rodio::Source;

use crate::audio::limiter::Limiter;
use crate::audio::player::{Player, Seekable};
use crate::audio::resample::Resampler;
use crate::audio::types::{ChannelCount, SampleRate};

#[derive(Clone)]
pub struct Mixer {
    inner: rodio::mixer::Mixer,
    channels: ChannelCount,
    rate: SampleRate,
}

pub type MixerOutput = Limiter<MixerSource>;

pub fn mixer(channels: ChannelCount, rate: SampleRate) -> (Mixer, MixerOutput) {
    let (inner, source) = rodio::mixer::mixer(channels, rate);
    let mixer = Mixer {
        inner,
        channels,
        rate,
    };
    (mixer, Limiter::new(source, channels.get(), rate.get()))
}

impl Mixer {
    /// The song is in the player before the mixer asks it for sound. The other way round the player
    /// begins with silence, and a seek right after goes there and not into the song.
    pub fn play(&self, song: impl Source + Send + 'static, volume: f32, paused: bool) -> Player {
        let (player, song, seeks) = Player::new(song, volume, paused);
        let song = Resampler::new(song, self.channels, self.rate);
        self.inner.add(Seekable::new(song, seeks));
        player
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::player::Seek;
    use std::time::Duration;

    const RATE: u32 = 8_000;

    fn eight_khz() -> (Mixer, MixerOutput) {
        mixer(ChannelCount::MIN, SampleRate::new(RATE).unwrap())
    }

    /// Ten seconds; every sample tells its second. Reading `hole` panics.
    struct Seconds {
        at: u32,
        hole: u32,
    }

    impl Iterator for Seconds {
        type Item = f32;

        fn next(&mut self) -> Option<f32> {
            assert!(self.at < self.hole, "a hole in the file");
            self.at += 1;
            (self.at <= 10 * RATE).then_some((self.at / RATE) as f32 / 100.0)
        }
    }

    impl Source for Seconds {
        fn current_span_len(&self) -> Option<usize> {
            None
        }
        fn channels(&self) -> ChannelCount {
            ChannelCount::MIN
        }
        fn sample_rate(&self) -> SampleRate {
            SampleRate::new(RATE).unwrap()
        }
        fn total_duration(&self) -> Option<Duration> {
            Some(Duration::from_secs(10))
        }
        fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
            self.at = (pos.as_secs_f64() * f64::from(RATE)) as u32;
            assert!(self.at < self.hole, "a hole in the file");
            Ok(())
        }
    }

    const WHOLE: Seconds = Seconds {
        at: 0,
        hole: u32::MAX,
    };

    /// The last sample of the next `ms`.
    fn hear(output: &mut MixerOutput, ms: u32) -> f32 {
        (0..RATE * ms / 1000).fold(0.0, |_, _| output.sample())
    }

    #[test]
    fn a_seek_waits_for_the_output_and_also_works_in_a_pause() {
        for paused in [false, true] {
            let (mixer, mut output) = eight_khz();
            let player = mixer.play(WHOLE, 1.0, paused);
            assert!(matches!(
                player.try_seek(Duration::from_secs(3)).wait(),
                Seek::Waits
            ));
            // The later wish counts.
            let _ = player.try_seek(Duration::from_secs(5));
            hear(&mut output, 200);
            assert_eq!(player.is_paused(), paused);
            player.play();
            assert!((hear(&mut output, 200) - 0.05).abs() < 0.001);
            assert_eq!(player.get_pos().as_secs(), 5);
        }
    }

    #[test]
    fn a_seek_without_any_output_ends_at_once() {
        let (mixer, output) = eight_khz();
        drop(output);
        let started = std::time::Instant::now();
        let player = mixer.play(WHOLE, 1.0, false);
        assert!(matches!(
            player.try_seek(Duration::from_secs(3)).wait(),
            Seek::Waits
        ));
        assert!(started.elapsed() < Duration::from_millis(100));
    }

    #[test]
    fn a_song_that_breaks_ends_alone() {
        let (mixer, mut output) = eight_khz();
        let whole = mixer.play(WHOLE, 1.0, false);
        let torn = mixer.play(Seconds { at: 0, hole: RATE }, 1.0, false);
        hear(&mut output, 500);
        assert!(!torn.empty() && !torn.broke());
        hear(&mut output, 700);
        assert!(torn.empty() && torn.broke());
        assert!(!whole.empty() && !whole.broke());
        assert!((hear(&mut output, 1_000) - 0.02).abs() < 0.001);
    }

    #[test]
    fn a_seek_into_the_hole_ends_the_song() {
        let (mixer, mut output) = eight_khz();
        let torn = mixer.play(
            Seconds {
                at: 0,
                hole: 3 * RATE,
            },
            1.0,
            false,
        );
        let answer = torn.try_seek(Duration::from_secs(4));
        hear(&mut output, 100);
        assert!(matches!(answer.wait(), Seek::Refused(_)));
        assert!(torn.empty() && torn.broke());
    }
}
