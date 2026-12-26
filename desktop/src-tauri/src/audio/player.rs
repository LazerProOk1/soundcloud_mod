//! The player of rodio with a seek that has a limit. Its own waits for the output, and with the
//! headphones pulled out it waits for ever.

use std::ops::Deref;
use std::sync::mpsc::{Receiver, Sender};
use std::time::Duration;

use rodio::queue::SourcesQueueOutput;
use rodio::source::SeekError;
use rodio::Source;

use crate::audio::types::{ChannelCount, SampleRate};

/// An output that runs answers within a buffer, about 50 ms.
const SEEK_TIMEOUT: Duration = Duration::from_millis(500);
/// How often the output looks for a seek: every 3 ms or so.
const LOOK_EVERY_FRAMES: usize = 128;

struct SeekOrder {
    to: Duration,
    answer: Sender<Result<(), SeekError>>,
}

/// What came of a seek.
pub enum Seek {
    Done,
    Refused(SeekError),
    /// The output takes no sound now. The song goes to the place once it does.
    Waits,
}

pub struct SeekAnswer(Receiver<Result<(), SeekError>>);

impl SeekAnswer {
    pub fn wait(self) -> Seek {
        match self.0.recv_timeout(SEEK_TIMEOUT) {
            Ok(Ok(())) => Seek::Done,
            Ok(Err(error)) => Seek::Refused(error),
            Err(_) => Seek::Waits,
        }
    }
}

pub struct Player {
    inner: rodio::Player,
    seeks: Sender<SeekOrder>,
}

impl Player {
    /// The player of `song`, and what the mixer needs: its sound and the seeks for `Seekable`.
    pub fn new(
        song: impl Source + Send + 'static,
        volume: f32,
        paused: bool,
    ) -> (Self, SourcesQueueOutput, SeekOrders) {
        let (inner, sound) = rodio::Player::new();
        inner.set_volume(volume);
        if paused {
            inner.pause();
        }
        inner.append(song);
        let (seeks, orders) = std::sync::mpsc::channel();
        (Self { inner, seeks }, sound, SeekOrders(orders))
    }

    /// Takes the place of rodio's own, which waits without a limit. Wait for the answer without the
    /// lock of the player.
    pub fn try_seek(&self, to: Duration) -> SeekAnswer {
        let (answer, answered) = std::sync::mpsc::channel();
        // Without an output nobody is there to take it; the answer then ends at once.
        self.seeks.send(SeekOrder { to, answer }).ok();
        SeekAnswer(answered)
    }
}

impl Deref for Player {
    type Target = rodio::Player;

    fn deref(&self) -> &rodio::Player {
        &self.inner
    }
}

pub struct SeekOrders(Receiver<SeekOrder>);

/// Carries the seeks out on the thread of the output, between two frames.
pub struct Seekable<S> {
    source: S,
    orders: SeekOrders,
    left: usize,
}

impl<S: Source> Seekable<S> {
    pub fn new(source: S, orders: SeekOrders) -> Self {
        Self {
            left: Self::look_every(&source),
            source,
            orders,
        }
    }

    fn look_every(source: &S) -> usize {
        LOOK_EVERY_FRAMES * usize::from(source.channels().get())
    }
}

impl<S: Source> Iterator for Seekable<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.source.next()?;
        self.left -= 1;
        if self.left == 0 {
            self.left = Self::look_every(&self.source);
            // Of several places only the last one is wanted.
            if let Some(order) = self.orders.0.try_iter().last() {
                order.answer.send(self.source.try_seek(order.to)).ok();
            }
        }
        Some(sample)
    }
}

impl<S: Source> Source for Seekable<S> {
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
