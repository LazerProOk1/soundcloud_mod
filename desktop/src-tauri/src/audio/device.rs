use std::num::{NonZeroU16, NonZeroU32};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SizedSample, SupportedBufferSize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::app::diagnostics;
use crate::audio::engine;
use crate::audio::mixer::{mixer, Mixer, MixerOutput};
use crate::audio::state::AudioState;
use crate::audio::types::{AudioSink, AudioThreadCmd};

/// A switch waits for the audio thread to answer; a dead output device must not freeze
/// the caller (the settings menu, the tray) for good.
const DEVICE_SWITCH_TIMEOUT: Duration = Duration::from_secs(10);

/// An open output and the mixer it plays. rodio's own one cannot be paused, and an open stream
/// keeps the computer awake even in silence.
pub struct OutputSink {
    mixer: Mixer,
    stream: cpal::Stream,
}

impl OutputSink {
    pub fn mixer(&self) -> &Mixer {
        &self.mixer
    }

    pub fn rest(&self) -> Result<(), String> {
        self.stream.pause().map_err(|e| e.to_string())
    }

    pub fn wake(&self) -> Result<(), String> {
        self.stream.play().map_err(|e| e.to_string())
    }

    fn open(
        device: &cpal::Device,
        channels: Option<NonZeroU16>,
        on_error: impl FnMut(cpal::Error) + Send + 'static,
    ) -> Result<Self, String> {
        let default = device
            .default_output_config()
            .map_err(|e| format!("no output format: {e}"))?;
        let channels = channels
            .or(NonZeroU16::new(default.channels()))
            .ok_or("the output has no channels")?;
        let rate = NonZeroU32::new(default.sample_rate()).ok_or("the output has no sample rate")?;
        // Windows names its own period here, not a limit, and takes a longer buffer.
        let limits = if cfg!(windows) {
            SupportedBufferSize::Unknown
        } else {
            *default.buffer_size()
        };
        let config = cpal::StreamConfig {
            channels: channels.get(),
            sample_rate: rate.get(),
            buffer_size: cpal::BufferSize::Fixed(buffer_frames(rate.get(), limits)),
        };
        let (mixer, source) = mixer(channels, rate);
        let stream = match default.sample_format() {
            cpal::SampleFormat::F32 => build::<f32>(device, config, source, on_error),
            cpal::SampleFormat::F64 => build::<f64>(device, config, source, on_error),
            cpal::SampleFormat::I8 => build::<i8>(device, config, source, on_error),
            cpal::SampleFormat::I16 => build::<i16>(device, config, source, on_error),
            cpal::SampleFormat::I24 => build::<cpal::I24>(device, config, source, on_error),
            cpal::SampleFormat::I32 => build::<i32>(device, config, source, on_error),
            cpal::SampleFormat::I64 => build::<i64>(device, config, source, on_error),
            cpal::SampleFormat::U8 => build::<u8>(device, config, source, on_error),
            cpal::SampleFormat::U16 => build::<u16>(device, config, source, on_error),
            cpal::SampleFormat::U24 => build::<cpal::U24>(device, config, source, on_error),
            cpal::SampleFormat::U32 => build::<u32>(device, config, source, on_error),
            cpal::SampleFormat::U64 => build::<u64>(device, config, source, on_error),
            other => return Err(format!("unsupported sample format {other}")),
        }
        .map_err(|e| e.to_string())?;
        let sink = Self { mixer, stream };
        sink.wake()?;
        Ok(sink)
    }
}

/// About 50 ms of sound, in a power of two, or as near to it as the output goes. Bluetooth headphones
/// on a Mac take 20 ms at most, and an output asked for more does not open at all.
fn buffer_frames(rate: u32, limits: SupportedBufferSize) -> u32 {
    let frames = rate / 20;
    let above = frames.next_power_of_two();
    let wanted = if above - frames < frames - above / 2 {
        above
    } else {
        above / 2
    };
    match limits {
        SupportedBufferSize::Range { min, max } => wanted.min(max).max(min),
        SupportedBufferSize::Unknown => wanted,
    }
}

fn build<T: SizedSample + FromSample<f32>>(
    device: &cpal::Device,
    config: cpal::StreamConfig,
    mut source: MixerOutput,
    on_error: impl FnMut(cpal::Error) + Send + 'static,
) -> Result<cpal::Stream, cpal::Error> {
    device.build_output_stream::<T, _, _>(
        config,
        move |data, _| {
            for sample in data.iter_mut() {
                *sample = T::from_sample(source.sample());
            }
        },
        on_error,
        None,
    )
}

/// cpal also reports what an open stream survives: a late buffer, or the system moving it to another
/// output. Opening the output again for those would cut the song for nothing.
fn ends_the_stream(kind: cpal::ErrorKind) -> bool {
    use cpal::ErrorKind::{DeviceChanged, RealtimeDenied, Xrun};
    !matches!(kind, DeviceChanged | RealtimeDenied | Xrun)
}

pub fn open_device_sink(
    device_id: Option<&str>,
    reconnect_tx: &std::sync::mpsc::Sender<AudioThreadCmd>,
    error_flag: &Arc<AtomicBool>,
) -> Result<OutputSink, String> {
    let host = cpal::default_host();
    let device = if let Some(id) = device_id {
        host.output_devices()
            .map_err(|e| format!("Failed to list audio outputs: {e}"))?
            .find(|dev| dev.id().ok().is_some_and(|value| value.to_string() == id))
            .ok_or_else(|| format!("Device '{id}' not found"))?
    } else {
        host.default_output_device()
            .ok_or_else(|| "No default audio output".to_string())?
    };

    let default_channels = if cfg!(windows) {
        device
            .default_output_config()
            .ok()
            .map(|config| config.channels())
    } else {
        None
    };

    let opened = crate::audio::output_policy::open_channel_layout(
        cfg!(windows),
        default_channels,
        |channels| {
            let tx = reconnect_tx.clone();
            let err_flag = error_flag.clone();
            let sent = AtomicBool::new(false);
            OutputSink::open(&device, channels, move |err| {
                eprintln!("[audio] stream error: {err}");
                if !ends_the_stream(err.kind()) {
                    return;
                }
                err_flag.store(true, Ordering::Relaxed);
                if !sent.swap(true, Ordering::Relaxed) {
                    tx.send(AudioThreadCmd::Reconnect).ok();
                }
            })
        },
    );
    opened.map_err(|e| {
        format!(
            "Failed to open audio output '{}': {e}",
            device_id.unwrap_or("default")
        )
    })
}

pub fn list_devices() -> Vec<AudioSink> {
    #[cfg(target_os = "linux")]
    {
        audio_list_devices_pactl()
    }
    #[cfg(not(target_os = "linux"))]
    {
        audio_list_devices_cpal()
    }
}

pub fn switch_device(
    state: State<'_, AudioState>,
    device_name: Option<String>,
) -> Result<(), String> {
    let default_name = device_name
        .is_none()
        .then(current_default_output_name)
        .flatten();
    switch_to_device_internal(&state, device_name)?;
    if let Some(name) = default_name {
        *state.last_known_default_output.lock().unwrap() = Some(name);
    }
    Ok(())
}

pub fn set_follow_default_output(state: State<'_, AudioState>, follow: bool) {
    state.follow_default_output.store(follow, Ordering::Relaxed);
    if follow {
        *state.last_known_default_output.lock().unwrap() = current_default_output_name();
    }
}

pub fn start_default_output_monitor(app: &AppHandle) {
    let handle = app.clone();
    {
        let state = handle.state::<AudioState>();
        *state.last_known_default_output.lock().unwrap() = current_default_output_name();
    }

    std::thread::Builder::new()
        .name("audio-default-output".into())
        .spawn(move || {
            #[cfg(target_os = "linux")]
            start_pactl_subscribe_loop(&handle);

            #[cfg(not(target_os = "linux"))]
            start_polling_loop(&handle);
        })
        .expect("failed to spawn default-output monitor");
}

#[cfg(target_os = "linux")]
fn start_pactl_subscribe_loop(handle: &AppHandle) {
    use std::io::BufRead;

    loop {
        // Use pactl subscribe for instant sink change notifications
        let child = std::process::Command::new("pactl")
            .args(["subscribe"])
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .spawn();

        let Ok(mut child) = child else {
            // Fallback to polling if pactl subscribe fails
            eprintln!("[Audio] pactl subscribe failed, falling back to polling");
            start_polling_loop(handle);
            return;
        };

        let stdout = child.stdout.take().unwrap();
        let reader = std::io::BufReader::new(stdout);

        for line in reader.lines() {
            let Ok(line) = line else { break };
            // Listen for sink changes: "Event 'change' on sink #..."
            // and server changes (default sink changed): "Event 'change' on server"
            if !line.contains("sink") && !line.contains("server") {
                continue;
            }

            handle_default_output_change(handle);
        }

        // pactl subscribe exited, wait and retry
        let _ = child.wait();
        std::thread::sleep(Duration::from_secs(2));
    }
}

fn start_polling_loop(handle: &AppHandle) {
    loop {
        std::thread::sleep(Duration::from_secs(2));
        handle_default_output_change(handle);
    }
}

fn handle_default_output_change(handle: &AppHandle) {
    let state = handle.state::<AudioState>();
    if !state.follow_default_output.load(Ordering::Relaxed) {
        return;
    }

    let Some(current_default) = current_default_output_name() else {
        return;
    };

    if state.last_known_default_output.lock().unwrap().as_deref() == Some(current_default.as_str())
    {
        return;
    }

    diagnostics::log_native(
        handle,
        "INFO",
        format!("[Audio] Default output changed to '{current_default}'"),
    );

    if let Err(error) = switch_to_device_internal(&state, None) {
        diagnostics::log_native(
            handle,
            "WARN",
            format!("[Audio] Failed to follow default output: {error}"),
        );
        return;
    }

    *state.last_known_default_output.lock().unwrap() = Some(current_default.clone());
    handle
        .emit("audio:default-device-changed", current_default)
        .ok();
}

#[cfg(target_os = "linux")]
fn audio_list_devices_pactl() -> Vec<AudioSink> {
    let output = match std::process::Command::new("pactl")
        .args(["--format=json", "list", "sinks"])
        .output()
    {
        Ok(output) if output.status.success() => output.stdout,
        _ => return Vec::new(),
    };

    let default_sink = std::process::Command::new("pactl")
        .args(["get-default-sink"])
        .output()
        .ok()
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .unwrap_or_default();

    let sinks: Vec<serde_json::Value> = match serde_json::from_slice(&output) {
        Ok(value) => value,
        Err(_) => return Vec::new(),
    };

    sinks
        .iter()
        .filter_map(|sink| {
            let name = sink.get("name")?.as_str()?.to_string();
            let description = sink.get("description")?.as_str()?.to_string();
            Some(AudioSink {
                is_default: name == default_sink,
                name,
                description,
            })
        })
        .collect()
}

#[cfg(not(target_os = "linux"))]
fn audio_list_devices_cpal() -> Vec<AudioSink> {
    let host = cpal::default_host();
    let default_id = host
        .default_output_device()
        .and_then(|device| device.id().ok())
        .map(|id| id.to_string());

    let devices = match host.output_devices() {
        Ok(devices) => devices,
        Err(_) => return Vec::new(),
    };

    devices
        .filter_map(|dev| {
            let id = dev.id().ok()?.to_string();
            let description = dev
                .description()
                .ok()
                .map(|desc| desc.name().to_string())
                .unwrap_or_else(|| id.clone());
            Some(AudioSink {
                is_default: default_id.as_deref() == Some(id.as_str()),
                name: id,
                description,
            })
        })
        .collect()
}

pub fn current_default_output_name() -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("pactl")
            .args(["get-default-sink"])
            .output()
            .ok()
            .and_then(|output| {
                if output.status.success() {
                    let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
                    (!value.is_empty()).then_some(value)
                } else {
                    None
                }
            })
    }
    #[cfg(not(target_os = "linux"))]
    {
        cpal::default_host()
            .default_output_device()
            .and_then(|device| device.id().ok())
            .map(|id| id.to_string())
    }
}

fn switch_to_device_internal(
    state: &AudioState,
    device_name: Option<String>,
) -> Result<(), String> {
    // A growing stream cannot be reconstructed until its final cache file exists.
    // Leave the working output untouched rather than reporting a successful silent switch.
    if state.has_track.load(Ordering::Relaxed) && !engine::can_reload_current_track(state) {
        return Err("Cannot switch output while this track is still buffering; try again once it has downloaded".into());
    }
    #[cfg(target_os = "linux")]
    let switch_name: Option<String> = {
        if let Some(ref name) = device_name {
            let status = std::process::Command::new("pactl")
                .args(["set-default-sink", name])
                .status()
                .map_err(|e| format!("pactl failed: {e}"))?;
            if !status.success() {
                return Err(format!("pactl could not select the output: {status}"));
            }
        }
        None
    };
    #[cfg(not(target_os = "linux"))]
    let switch_name: Option<String> = device_name;

    let (reply_tx, reply_rx) = std::sync::mpsc::channel();
    state
        .audio_tx
        .send(AudioThreadCmd::SwitchDevice {
            name: switch_name,
            reply: reply_tx,
        })
        .map_err(|e| e.to_string())?;

    let new_mixer: Mixer = reply_rx
        .recv_timeout(DEVICE_SWITCH_TIMEOUT)
        .map_err(|e| format!("Device switch failed: {}", e))??;

    // A failed switch must not cancel an in-flight load or stop the old player.
    // Keep the old player until reload has captured its pause state and song position.
    state.load_gen.fetch_add(1, Ordering::Relaxed);
    *state.mixer.lock().unwrap() = new_mixer;
    engine::reload_current_track(state)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::num::NonZero;
    use std::sync::{mpsc, Mutex};

    /// One second of mono PCM; the real decoder and player run against in-memory mixers.
    fn silence_wav() -> Arc<[u8]> {
        let bytes = 16_000u32;
        let mut wav = b"RIFF".to_vec();
        wav.extend((36 + bytes).to_le_bytes());
        wav.extend(b"WAVEfmt ");
        wav.extend(16u32.to_le_bytes());
        wav.extend(1u16.to_le_bytes());
        wav.extend(1u16.to_le_bytes());
        wav.extend(8_000u32.to_le_bytes());
        wav.extend(16_000u32.to_le_bytes());
        wav.extend(2u16.to_le_bytes());
        wav.extend(16u16.to_le_bytes());
        wav.extend(b"data");
        wav.extend(bytes.to_le_bytes());
        wav.resize(44 + bytes as usize, 0);
        wav.into()
    }

    fn playing_track(paused: bool) -> (AudioState, mpsc::Receiver<AudioThreadCmd>) {
        let (tx, rx) = mpsc::channel();
        let (mixer, _output) =
            crate::audio::mixer::mixer(NonZero::new(1).unwrap(), NonZero::new(8_000).unwrap());
        let state = super::super::state::state_for_output(
            Arc::new(Mutex::new(mixer)),
            tx,
            Arc::default(),
            Arc::default(),
        );
        let silence = rodio::source::Zero::new(NonZero::<u16>::MIN, NonZero::new(8_000).unwrap());
        let player = state.mixer.lock().unwrap().play(silence, 1.0, paused);
        *state.player.lock().unwrap() = Some(player);
        *state.song_pos_secs.lock().unwrap() = 0.25;
        *state.source_bytes.lock().unwrap() = Some(silence_wav());
        state.has_track.store(true, Ordering::Relaxed);
        (state, rx)
    }

    #[test]
    fn the_buffer_holds_about_fifty_milliseconds() {
        let any = SupportedBufferSize::Unknown;
        assert_eq!(buffer_frames(44_100, any), 2048);
        assert_eq!(buffer_frames(48_000, any), 2048);
        assert_eq!(buffer_frames(96_000, any), 4096);
        assert_eq!(buffer_frames(8_000, any), 512);
    }

    #[test]
    fn the_buffer_keeps_to_the_limits_of_the_output() {
        let headphones = SupportedBufferSize::Range { min: 15, max: 960 };
        assert_eq!(buffer_frames(48_000, headphones), 960);
        let speakers = SupportedBufferSize::Range { min: 15, max: 4096 };
        assert_eq!(buffer_frames(48_000, speakers), 2048);
        let slow = SupportedBufferSize::Range {
            min: 4096,
            max: 8192,
        };
        assert_eq!(buffer_frames(48_000, slow), 4096);
    }

    #[test]
    fn a_late_buffer_does_not_open_the_output_again() {
        use cpal::ErrorKind;
        assert!(!ends_the_stream(ErrorKind::Xrun));
        assert!(!ends_the_stream(ErrorKind::DeviceChanged));
        assert!(ends_the_stream(ErrorKind::DeviceNotAvailable));
        assert!(ends_the_stream(ErrorKind::StreamInvalidated));
    }

    #[test]
    fn unavailable_output_does_not_stop_or_cancel_playback() {
        let (state, rx) = playing_track(false);
        let worker = std::thread::spawn(move || {
            let AudioThreadCmd::SwitchDevice { reply, .. } = rx.recv().unwrap() else {
                panic!("unexpected command")
            };
            reply.send(Err("offline".into())).unwrap();
        });
        assert!(switch_to_device_internal(&state, None).is_err());
        worker.join().unwrap();
        assert!(state.player.lock().unwrap().is_some());
        assert!(state.has_track.load(Ordering::Relaxed));
        assert_eq!(state.load_gen.load(Ordering::Relaxed), 0);
        assert_eq!(*state.song_pos_secs.lock().unwrap(), 0.25);
    }

    #[test]
    fn keep_buffering_on_old_output_when_no_rebuild_source_exists() {
        let (state, rx) = playing_track(false);
        *state.source_bytes.lock().unwrap() = None;
        assert!(switch_to_device_internal(&state, None).is_err());
        assert!(matches!(rx.try_recv(), Err(mpsc::TryRecvError::Empty)));
        assert!(state.player.lock().unwrap().is_some());
    }

    #[test]
    fn cached_track_resumes_at_the_same_position_with_its_pause_state() {
        for paused in [true, false] {
            let (state, rx) = playing_track(paused);
            let stop = Arc::new(AtomicBool::new(false));
            let done = stop.clone();
            let worker = std::thread::spawn(move || {
                let AudioThreadCmd::SwitchDevice { reply, .. } = rx.recv().unwrap() else {
                    panic!("unexpected command")
                };
                let (mixer, mut output) =
                    crate::audio::mixer::mixer(NonZero::new(1).unwrap(), NonZero::new(8000).unwrap());
                reply.send(Ok(mixer)).unwrap();
                // rodio seeks on the audio thread; pump small chunks with a bounded lifetime.
                let start = std::time::Instant::now();
                while !done.load(Ordering::Relaxed) && start.elapsed() < Duration::from_secs(3) {
                    for _ in 0..32 {
                        output.sample();
                    }
                    std::thread::sleep(Duration::from_millis(1));
                }
            });
            let result = switch_to_device_internal(&state, None);
            stop.store(true, Ordering::Relaxed);
            worker.join().unwrap();
            result.unwrap();
            let players = state.player.lock().unwrap();
            let player = players.as_ref().unwrap();
            assert_eq!(player.is_paused(), paused);
            assert!(state.has_track.load(Ordering::Relaxed));
            assert_eq!(*state.last_wall_pos_secs.lock().unwrap(), 0.25);
        }
    }
}
