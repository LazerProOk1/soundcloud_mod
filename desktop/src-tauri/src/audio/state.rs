use std::num::{NonZeroU16, NonZeroU32};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::app::diagnostics;
use crate::audio::analyser::AnalyserBuffer;
use crate::audio::device::{open_device_sink, OutputSink};
use crate::audio::eq::SongGain;
use crate::audio::mixer::Mixer;
use crate::audio::output_policy::OutputSelection;
use crate::audio::player::{Following, Player};
use crate::audio::types::{
    AudioThreadCmd, EqParams, LyricsTimingLine, MediaCmd, REST_AFTER_MS,
};

pub struct LyricsTimelineState {
    pub lines: Vec<LyricsTimingLine>,
    pub active_index: Option<usize>,
}

/// The playing track changes its volume on its own: it rises, or it fades out before a pause.
#[derive(Default)]
pub struct Glide {
    /// False once it is over or was called off. While true, the volume belongs to it.
    pub alive: Arc<AtomicBool>,
    pub pausing: bool,
}

/// The next song of an album, opened ahead. It is in the player already; the rest of the state changes
/// over once it begins.
pub struct NextSong {
    pub place: Following,
    pub bytes: Arc<[u8]>,
    pub gain: SongGain,
    pub duration_secs: Option<f64>,
    pub from_secs: f64,
    /// `load_gen` of the song it stands behind.
    pub generation: u64,
}

/// When the output was last needed, and whether it rests since.
pub struct OutputRest {
    needed_at: Instant,
    resting: bool,
}

pub struct AudioState {
    pub player: Arc<Mutex<Option<Player>>>,
    pub mixer: Arc<Mutex<Mixer>>,
    pub eq_params: Arc<RwLock<EqParams>>,
    pub normalization_enabled: AtomicBool,
    pub normalization_gain: Mutex<SongGain>,
    pub volume: Arc<Mutex<f32>>,
    pub playback_rate: Mutex<f32>,
    /// Accumulated song content position in seconds (accounts for playback rate).
    /// Unlike `player.get_pos()` which returns wall-clock time, this tracks
    /// how far into the audio file we've actually played.
    pub song_pos_secs: Mutex<f64>,
    /// Last wall-clock position from `player.get_pos()` seen in the tick loop.
    /// Used to compute deltas for `song_pos_secs`.
    pub last_wall_pos_secs: Mutex<f64>,
    pub has_track: AtomicBool,
    pub ended_notified: AtomicBool,
    pub suppress_ended_until_ms: AtomicU64,
    pub device_error: Arc<AtomicBool>,
    pub device_reconnected: Arc<AtomicBool>,
    pub load_gen: AtomicU64,
    /// One-shot: when the next track is committed, fade the previous one out over this
    /// many ms (overlapping crossfade) instead of cutting it. 0 = cut.
    pub handoff_fade_ms: AtomicU64,
    /// Fade-out shape for the handoff: 0 equal-power, 1 linear, 2 S-curve.
    pub handoff_curve: std::sync::atomic::AtomicU8,
    /// One-shot: the next track rises from silence over this many ms. 0 = starts at once.
    pub rise_ms: AtomicU64,
    /// Bumped to silence the tracks that are still fading out (pause, stop, a seek).
    pub leaving_gen: Arc<AtomicU64>,
    pub glide: Mutex<Glide>,
    pub media_tx: Mutex<Option<std::sync::mpsc::Sender<MediaCmd>>>,
    pub audio_tx: std::sync::mpsc::Sender<AudioThreadCmd>,
    pub source_bytes: Mutex<Option<Arc<[u8]>>>,
    pub next_song: Mutex<Option<NextSong>>,
    /// Raised by every wish about the next song: one that is still being opened comes too late then.
    pub next_gen: AtomicU64,
    /// Streamed track: cache file it will be saved to (used to rebuild on seek/reload).
    pub stream_final_path: Mutex<Option<std::path::PathBuf>>,
    pub follow_default_output: AtomicBool,
    pub last_known_default_output: Mutex<Option<String>>,
    pub lyrics_timeline: Mutex<Option<LyricsTimelineState>>,
    pub analyser_buffer: Arc<AnalyserBuffer>,
    pub output_rest: Mutex<OutputRest>,
}

/// A device that does not answer must not hold up the caller for good.
const WAKE_TIMEOUT: Duration = Duration::from_secs(1);

impl AudioState {
    /// Call before the sound starts and before a seek: rodio seeks on the output's own thread, so
    /// with a resting output a seek would wait for ever.
    pub fn wake_output(&self) {
        let mut rest = self.output_rest.lock().unwrap();
        rest.needed_at = Instant::now();
        if !rest.resting {
            return;
        }
        rest.resting = false;
        let (reply_tx, reply_rx) = std::sync::mpsc::channel();
        if self.audio_tx.send(AudioThreadCmd::Wake(reply_tx)).is_ok() {
            reply_rx.recv_timeout(WAKE_TIMEOUT).ok();
        }
    }

    /// Lets the output rest once nothing has sounded for a while.
    pub fn rest_when_quiet(&self, sounding: bool) {
        let mut rest = self.output_rest.lock().unwrap();
        if sounding {
            rest.needed_at = Instant::now();
        } else if !rest.resting
            // Without a device the thread is busy looking for one, and would not answer.
            && !self.device_error.load(Ordering::Relaxed)
            && rest.needed_at.elapsed() >= Duration::from_millis(REST_AFTER_MS)
            && self.audio_tx.send(AudioThreadCmd::Rest).is_ok()
        {
            rest.resting = true;
        }
    }
}

/// Without an output device the audio thread keeps retrying with this backoff.
const DEVICE_RETRY_MIN_MS: u64 = 1_000;
const DEVICE_RETRY_MAX_MS: u64 = 30_000;

pub fn init(app: AppHandle) -> AudioState {
    let (cmd_tx, cmd_rx) = std::sync::mpsc::channel::<AudioThreadCmd>();
    let device_error_flag = Arc::new(AtomicBool::new(false));
    let reconnected_flag = Arc::new(AtomicBool::new(false));

    // Starting with no output device is normal (Bluetooth off, HDMI unplugged, remote session)
    // and must not block the app: mixing goes into this silent mixer until a device opens, then
    // the thread swaps its contents for the real one without touching the state layout.
    let (silent_mixer, _silent_output) = crate::audio::mixer::mixer(
        NonZeroU16::new(2).unwrap_or(NonZeroU16::MIN),
        NonZeroU32::new(48_000).unwrap_or(NonZeroU32::MIN),
    );
    let shared_mixer = Arc::new(Mutex::new(silent_mixer));

    let mixer_for_thread = shared_mixer.clone();
    let reconnected_for_thread = reconnected_flag.clone();
    let error_flag_for_thread = device_error_flag.clone();
    let cmd_tx_for_thread = cmd_tx.clone();
    std::thread::Builder::new()
        .name("audio-output".into())
        .spawn(move || {
            let mut retry_ms = DEVICE_RETRY_MIN_MS;
            let mut attempts = 0u32;
            let mut device_sink = loop {
                match open_device_sink(None, &cmd_tx_for_thread, &error_flag_for_thread) {
                    Ok(sink) => break sink,
                    Err(error) => {
                        attempts += 1;
                        error_flag_for_thread.store(true, Ordering::Relaxed);
                        if attempts == 1 {
                            diagnostics::log_native(
                                &app,
                                "ERROR",
                                format!(
                                    "[Audio] no output device: {error}; retrying in background"
                                ),
                            );
                        }
                        std::thread::sleep(Duration::from_millis(retry_ms));
                        retry_ms = (retry_ms * 2).min(DEVICE_RETRY_MAX_MS);
                    }
                }
            };
            *mixer_for_thread.lock().unwrap() = device_sink.mixer().clone();
            error_flag_for_thread.store(false, Ordering::Relaxed);
            if attempts > 0 {
                // The tick loop reloads the current track once a device is available.
                diagnostics::log_native(
                    &app,
                    "INFO",
                    format!("[Audio] output device opened after {attempts} attempt(s)"),
                );
                reconnected_for_thread.store(true, Ordering::Release);
            }

            let mut selected = OutputSelection::default();
            // A device that appears while nothing plays rests at once too.
            let mut resting = false;
            let settle = |sink: &OutputSink, resting: bool| {
                if resting {
                    sink.rest().ok();
                }
            };
            loop {
                match cmd_rx.recv() {
                    Ok(AudioThreadCmd::SwitchDevice { name, reply }) => {
                        // Open the new device before dropping the current one, so a failed
                        // switch keeps playing instead of leaving the app without output.
                        match selected.switch_to(name, |id| {
                            open_device_sink(id, &cmd_tx_for_thread, &error_flag_for_thread)
                        }) {
                            Ok(new_sink) => {
                                settle(&new_sink, resting);
                                let mixer = new_sink.mixer().clone();
                                *mixer_for_thread.lock().unwrap() = mixer.clone();
                                // Release the old sink only once the new device is open.
                                drop(std::mem::replace(&mut device_sink, new_sink));
                                error_flag_for_thread.store(false, Ordering::Relaxed);
                                reply.send(Ok(mixer)).ok();
                            }
                            Err(error) => {
                                // Opening a different device failed; the active output is unchanged.
                                diagnostics::log_native(
                                    &app,
                                    "WARN",
                                    format!("[Audio] device switch failed: {error}"),
                                );
                                reply.send(Err(error)).ok();
                            }
                        }
                    }
                    Ok(AudioThreadCmd::Reconnect) => {
                        std::thread::sleep(Duration::from_millis(500));
                        match selected.reconnect(|id| {
                            open_device_sink(id, &cmd_tx_for_thread, &error_flag_for_thread)
                        }) {
                            Ok(new_sink) => {
                                settle(&new_sink, resting);
                                *mixer_for_thread.lock().unwrap() = new_sink.mixer().clone();
                                drop(std::mem::replace(&mut device_sink, new_sink));
                                error_flag_for_thread.store(false, Ordering::Relaxed);
                                reconnected_for_thread.store(true, Ordering::Release);
                            }
                            // The tick loop and `play` retry; a dead output must not kill the thread.
                            Err(error) => {
                                error_flag_for_thread.store(true, Ordering::Relaxed);
                                diagnostics::log_native(
                                    &app,
                                    "WARN",
                                    format!("[Audio] reconnect failed: {error}"),
                                );
                            }
                        }
                    }
                    Ok(AudioThreadCmd::Rest) => {
                        resting = true;
                        if let Err(error) = device_sink.rest() {
                            diagnostics::log_native(
                                &app,
                                "WARN",
                                format!("[Audio] the output did not pause: {error}"),
                            );
                        }
                    }
                    Ok(AudioThreadCmd::Wake(reply)) => {
                        resting = false;
                        if let Err(error) = device_sink.wake() {
                            // The device went away meanwhile: open it anew.
                            error_flag_for_thread.store(true, Ordering::Relaxed);
                            cmd_tx_for_thread.send(AudioThreadCmd::Reconnect).ok();
                            diagnostics::log_native(
                                &app,
                                "WARN",
                                format!("[Audio] the output did not resume: {error}"),
                            );
                        }
                        reply.send(()).ok();
                    }
                    Err(_) => break,
                }
            }
        })
        .expect("failed to spawn audio thread");

    state_for_output(shared_mixer, cmd_tx, device_error_flag, reconnected_flag)
}

pub(super) fn state_for_output(
    shared_mixer: Arc<Mutex<Mixer>>,
    cmd_tx: std::sync::mpsc::Sender<AudioThreadCmd>,
    device_error_flag: Arc<AtomicBool>,
    reconnected_flag: Arc<AtomicBool>,
) -> AudioState {
    AudioState {
        player: Arc::new(Mutex::new(None)),
        mixer: shared_mixer,
        eq_params: Arc::new(RwLock::new(EqParams::default())),
        normalization_enabled: AtomicBool::new(true),
        normalization_gain: Mutex::default(),
        volume: Arc::new(Mutex::new(0.25)),
        playback_rate: Mutex::new(1.0),
        song_pos_secs: Mutex::new(0.0),
        last_wall_pos_secs: Mutex::new(0.0),
        has_track: AtomicBool::new(false),
        ended_notified: AtomicBool::new(false),
        suppress_ended_until_ms: AtomicU64::new(0),
        device_error: device_error_flag,
        device_reconnected: reconnected_flag,
        load_gen: AtomicU64::new(0),
        handoff_fade_ms: AtomicU64::new(0),
        handoff_curve: std::sync::atomic::AtomicU8::new(0),
        rise_ms: AtomicU64::new(0),
        leaving_gen: Arc::default(),
        glide: Mutex::default(),
        media_tx: Mutex::new(None),
        audio_tx: cmd_tx,
        source_bytes: Mutex::new(None),
        next_song: Mutex::new(None),
        next_gen: AtomicU64::new(0),
        stream_final_path: Mutex::new(None),
        follow_default_output: AtomicBool::new(true),
        last_known_default_output: Mutex::new(None),
        lyrics_timeline: Mutex::new(None),
        analyser_buffer: AnalyserBuffer::new(),
        output_rest: Mutex::new(OutputRest {
            needed_at: Instant::now(),
            resting: false,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_output_rests_after_silence_and_wakes_before_the_sound() {
        let (tx, rx) = std::sync::mpsc::channel();
        let (mixer, _output) = crate::audio::mixer::mixer(NonZeroU16::MIN, NonZeroU32::MIN);
        let state = state_for_output(
            Arc::new(Mutex::new(mixer)),
            tx,
            Arc::default(),
            Arc::default(),
        );
        state.rest_when_quiet(false);
        assert!(rx.try_recv().is_err(), "too early to rest");

        let long_ago = Instant::now() - Duration::from_millis(REST_AFTER_MS);
        state.output_rest.lock().unwrap().needed_at = long_ago;
        state.rest_when_quiet(true);
        assert!(rx.try_recv().is_err(), "music plays");

        state.output_rest.lock().unwrap().needed_at = long_ago;
        state.rest_when_quiet(false);
        state.rest_when_quiet(false);
        assert!(matches!(rx.try_recv(), Ok(AudioThreadCmd::Rest)));
        assert!(rx.try_recv().is_err(), "asked once");

        let output = std::thread::spawn(move || {
            let Ok(AudioThreadCmd::Wake(reply)) = rx.recv() else {
                panic!("unexpected command")
            };
            reply.send(()).unwrap();
            rx
        });
        state.wake_output();
        let rx = output.join().unwrap();
        state.wake_output();
        state.rest_when_quiet(false);
        assert!(rx.try_recv().is_err(), "awake, and needed a moment ago");
    }
}
