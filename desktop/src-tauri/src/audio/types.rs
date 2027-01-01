use std::num::NonZero;
use std::sync::mpsc::Sender;
use std::sync::Mutex;

use crate::audio::eq::Filters;
use crate::audio::mixer::Mixer;

pub const EQ_BANDS: usize = 10;
pub const EQ_FREQS: [f64; EQ_BANDS] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];
pub const EQ_Q: f64 = 1.414;
pub const TICK_INTERVAL_MS: u64 = 50;

pub type ChannelCount = NonZero<u16>;
pub type SampleRate = NonZero<u32>;

pub struct EqParams {
    pub enabled: bool,
    pub gains: [f64; EQ_BANDS],
    /// Where the filters stood at the end of the last song, for one that follows without a pause.
    pub left: Mutex<Option<Filters>>,
}

impl Default for EqParams {
    fn default() -> Self {
        Self {
            enabled: false,
            gains: [0.0; EQ_BANDS],
            left: Mutex::new(None),
        }
    }
}

#[allow(clippy::enum_variant_names)]
pub enum MediaCmd {
    SetMetadata {
        title: String,
        artist: String,
        cover_url: Option<String>,
        duration_secs: f64,
    },
    SetPlaying(bool),
    SetPosition(f64),
}

pub enum AudioThreadCmd {
    SwitchDevice {
        name: Option<String>,
        reply: Sender<Result<Mixer, String>>,
    },
    Reconnect,
    /// Pauses the output while nothing sounds, so that the computer can go to sleep.
    Rest,
    /// Answers once the output runs again.
    Wake(Sender<()>),
}

#[derive(serde::Serialize)]
pub struct StreamLoadResult {
    pub streaming: bool,
    pub duration_secs: Option<f64>,
}

#[derive(serde::Serialize)]
pub struct AudioLoadResult {
    pub duration_secs: Option<f64>,
}

/// The song that stood ready behind the last one plays now.
#[derive(serde::Serialize, Clone)]
pub struct Advanced {
    pub key: Option<String>,
    pub duration_secs: Option<f64>,
}

#[derive(serde::Serialize, Clone)]
pub struct AudioSink {
    pub name: String,
    pub description: String,
    pub is_default: bool,
}

/// Silence this long and the output rests.
pub const REST_AFTER_MS: u64 = 20_000;
pub const STALL_THRESHOLD_MS: u64 = 2_000;
pub const STALL_COOLDOWN_MS: u64 = 10_000;

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsTimingLine {
    pub time_secs: f64,
}
