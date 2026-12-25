//! Where all songs come together. Takes the place of rodio's own mixer, which converts sample
//! rates roughly and lets the sum go past full scale.

use rodio::mixer::MixerSource;
use rodio::Player;

use crate::audio::limiter::Limiter;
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
    pub fn player(&self) -> Player {
        let (player, songs) = Player::new();
        self.inner
            .add(Resampler::new(songs, self.channels, self.rate));
        player
    }
}
