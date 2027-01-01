use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use rodio::source::SeekError;
use tauri::State;
use tokio::task;

use crate::audio::analysis::measured_gain;
use crate::audio::decode::{
    create_player_from_bytes, create_player_from_reader, is_ogg_opus, open_bytes,
};
use crate::audio::eq::SongGain;
use crate::audio::player::{Player, Seek, SeekAnswer};
use crate::audio::state::{AudioState, Glide, NextSong};
use crate::audio::types::{Advanced, AudioLoadResult, MediaCmd, StreamLoadResult, EQ_BANDS};
use crate::track_cache::live;

const ENDED_SUPPRESS_MS: u64 = 1200;

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn suppress_ended_temporarily(state: &AudioState) {
    state
        .suppress_ended_until_ms
        .store(now_ms() + ENDED_SUPPRESS_MS, Ordering::Relaxed);
}

fn volume_to_rodio(v: f64) -> f32 {
    (v / 100.0).clamp(0.0, 2.0) as f32
}

/// Seeks to a position in the song. rodio's `Speed` source multiplies seek targets by its
/// speed factor (it treats them as wall-clock time), so at 1.15x a seek to 60 s used to land
/// at 69 s while the lyrics and the progress bar showed 60 s. Divide the factor back out.
/// Also returns the value `get_pos()` reports right after the seek (wall-clock, not song time).
fn seek_song_pos(player: &Player, song_pos: f64) -> (SeekAnswer, f64) {
    let wall_pos = song_pos / f64::from(player.speed().max(0.01));
    (player.try_seek(Duration::from_secs_f64(wall_pos)), wall_pos)
}

/// The place of a player that has just been built, as `get_pos()` tells it.
fn seek_new_player(player: &Player, song_pos: f64) -> Result<f64, SeekError> {
    let (answer, wall_pos) = seek_song_pos(player, song_pos);
    match answer.wait() {
        Seek::Done => Ok(wall_pos),
        Seek::Waits => Ok(0.0),
        Seek::Refused(error) => Err(error),
    }
}

fn apply_current_rate(state: &AudioState, player: &Player) {
    let rate = *state.playback_rate.lock().unwrap();
    if (rate - 1.0).abs() > f32::EPSILON {
        player.set_speed(rate);
    }
}

fn commit_loaded_track(
    state: &AudioState,
    bytes: Option<Arc<[u8]>>,
    new_player: Player,
    normalization_gain: SongGain,
    generation: u64,
) -> bool {
    apply_current_rate(state, &new_player);
    state.wake_output();
    let mut player_guard = state.player.lock().unwrap();
    // `stop` and the next load raise the number before they take this lock, so a late track
    // cannot start over what the listener asked for after it.
    if state.load_gen.load(Ordering::Relaxed) != generation {
        new_player.stop();
        return false;
    }
    let fade_ms = state.handoff_fade_ms.swap(0, Ordering::Relaxed);
    let mut rise_ms = state.rise_ms.swap(0, Ordering::Relaxed);
    let curve = state.handoff_curve.load(Ordering::Relaxed);
    let old = player_guard.take();
    forget_next(state);
    end_glide(state, old.as_ref());
    let overlaps =
        fade_ms > 0 && old.as_ref().is_some_and(|old| !old.is_paused() && !old.empty());
    if fade_ms > 0 && !overlaps {
        // The download took longer than the previous track: there is nothing left to blend with.
        rise_ms = 0;
    }
    if rise_ms == 0 {
        new_player.set_volume(*state.volume.lock().unwrap());
    } else {
        glide(state, 0.0, false, rise_ms, curve);
    }
    *player_guard = Some(new_player);
    drop(player_guard);
    if let Some(old) = old {
        if overlaps {
            silence_leaving(state);
            fade_out_and_stop(old, fade_ms, curve, state);
        } else {
            old.stop();
        }
    }

    // None for streamed tracks: seeking goes through the decoder, or `source_bytes_or_cached`.
    if bytes.is_some() {
        *state.stream_final_path.lock().unwrap() = None;
    }
    *state.source_bytes.lock().unwrap() = bytes;
    *state.normalization_gain.lock().unwrap() = normalization_gain;
    // Reset song-position trackers to zero for the new track.
    *state.song_pos_secs.lock().unwrap() = 0.0;
    *state.last_wall_pos_secs.lock().unwrap() = 0.0;
    state.has_track.store(true, Ordering::Relaxed);
    state.ended_notified.store(false, Ordering::Relaxed);
    state.device_error.store(false, Ordering::Relaxed);
    true
}

/// Fade-out gain for t in 0..=1 (1 → 0). The new track fades in with the mirrored curve.
pub fn fade_out_gain(t: f32, curve: u8) -> f32 {
    let t = t.clamp(0.0, 1.0);
    match curve {
        1 => 1.0 - t,
        2 => 0.5 * (1.0 + (std::f32::consts::PI * t).cos()),
        // Equal power: the sum of both tracks' power stays constant, no dip in the middle.
        _ => (t * std::f32::consts::FRAC_PI_2).cos(),
    }
}

/// Keeps the previous track playing on the mixer while it fades out, then stops it.
/// This is what makes the crossfade an actual overlap rather than fade-out → fade-in.
fn fade_out_and_stop(old: Player, fade_ms: u64, curve: u8, state: &AudioState) {
    let leaving_gen = state.leaving_gen.clone();
    let volume = state.volume.clone();
    let mine = leaving_gen.load(Ordering::Relaxed);
    let mut from = share(state, &old);
    std::thread::spawn(move || {
        let mut now = from;
        let mut started = std::time::Instant::now();
        let mut total = Duration::from_millis(fade_ms);
        let mut hurried = false;
        loop {
            // Paused or moved elsewhere: the leaving track goes too, softly enough not to click.
            if !hurried && leaving_gen.load(Ordering::Relaxed) != mine {
                hurried = true;
                from = now;
                started = std::time::Instant::now();
                total = Duration::from_millis(60);
            }
            let elapsed = started.elapsed();
            if elapsed >= total || old.empty() {
                break;
            }
            now = from * fade_out_gain(elapsed.as_secs_f32() / total.as_secs_f32(), curve);
            // Read anew at each step: "mute" means this track too.
            old.set_volume(*volume.lock().unwrap() * now);
            std::thread::sleep(FADE_STEP);
        }
        old.stop();
    });
}

const FADE_STEP: Duration = Duration::from_millis(5);

/// Moves the volume of the playing track from the share `from` of the listener's volume up to all
/// of it, or down to silence and a pause. The caller holds the player.
///
/// It used to be done by the frames of the window: a hidden window draws none, and the next track
/// stayed silent.
fn glide(state: &AudioState, from: f32, pausing: bool, ms: u64, curve: u8) {
    let alive = Arc::new(AtomicBool::new(true));
    let last = std::mem::replace(
        &mut *state.glide.lock().unwrap(),
        Glide {
            alive: alive.clone(),
            pausing,
        },
    );
    last.alive.store(false, Ordering::Relaxed);
    let player = state.player.clone();
    let volume = state.volume.clone();
    std::thread::spawn(move || {
        let started = std::time::Instant::now();
        let total = Duration::from_millis(ms.max(1)).as_secs_f32();
        loop {
            {
                let guard = player.lock().unwrap();
                if !alive.load(Ordering::Relaxed) {
                    return;
                }
                let t = started.elapsed().as_secs_f32() / total;
                let share = if t >= 1.0 {
                    if pausing { 0.0 } else { 1.0 }
                } else if pausing {
                    from * fade_out_gain(t, curve)
                } else {
                    from + (1.0 - from) * fade_out_gain(1.0 - t, curve)
                };
                if let Some(player) = guard.as_ref() {
                    player.set_volume(*volume.lock().unwrap() * share);
                    if pausing && t >= 1.0 {
                        player.pause();
                    }
                }
                if t >= 1.0 {
                    alive.store(false, Ordering::Relaxed);
                    return;
                }
            }
            std::thread::sleep(FADE_STEP);
        }
    });
}

/// Calls the glide off; a pause it was leading to happens at once. The caller holds the player and
/// sets its volume.
fn end_glide(state: &AudioState, player: Option<&Player>) {
    let glide = state.glide.lock().unwrap();
    if glide.alive.swap(false, Ordering::Relaxed) && glide.pausing {
        if let Some(player) = player {
            player.pause();
        }
    }
}

fn silence_leaving(state: &AudioState) {
    state.leaving_gen.fetch_add(1, Ordering::Relaxed);
}

/// Share of the listener's volume the player sounds at now. While it is muted that cannot be told,
/// and all of it is taken: the sound may be turned on again.
fn share(state: &AudioState, player: &Player) -> f32 {
    let volume = *state.volume.lock().unwrap();
    if volume > 0.0 {
        (player.volume() / volume).clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Volume for a track that is about to be built: silence when it has to rise.
fn starting_volume(state: &AudioState) -> f32 {
    if state.rise_ms.load(Ordering::Relaxed) > 0 {
        0.0
    } else {
        *state.volume.lock().unwrap()
    }
}

/// For a song that was not measured yet: most are mastered to about -9 LUFS.
const UNMEASURED_GAIN: f32 = 0.56;

/// How loud a song begins. One that is played for the first time is taken for a usual one, and goes
/// over to its own gain in `even_out`.
fn first_gain(state: &AudioState, dir: Option<&Path>, key: Option<String>, len: u64) -> SongGain {
    let gain = if state.normalization_enabled.load(Ordering::Relaxed) {
        measured_gain(dir, key.as_deref(), len).unwrap_or(UNMEASURED_GAIN)
    } else {
        1.0
    };
    SongGain::new(key, gain)
}

async fn build_player_from_bytes(
    bytes: Arc<[u8]>,
    mixer: crate::audio::mixer::Mixer,
    volume: f32,
    gain: SongGain,
    start_paused: bool,
    eq_params: std::sync::Arc<std::sync::RwLock<crate::audio::types::EqParams>>,
    analyser_buffer: std::sync::Arc<crate::audio::analyser::AnalyserBuffer>,
) -> Result<(Arc<[u8]>, Player, Option<f64>), String> {
    task::spawn_blocking(move || {
        let (player, duration_secs) = create_player_from_bytes(
            &bytes,
            &mixer,
            volume,
            gain,
            start_paused,
            eq_params,
            analyser_buffer,
        )?;
        Ok((bytes, player, duration_secs))
    })
    .await
    .map_err(|e| format!("audio decode task failed: {e}"))?
}

/// Bytes of the current track: kept in memory for normal loads, read back from the cache
/// file for a streamed track once its download has finished.
fn source_bytes_or_cached(state: &AudioState) -> Option<Arc<[u8]>> {
    if let Some(bytes) = state.source_bytes.lock().unwrap().clone() {
        return Some(bytes);
    }
    let path = state.stream_final_path.lock().unwrap().clone()?;
    let data: Arc<[u8]> = Arc::from(std::fs::read(&path).ok()?);
    *state.source_bytes.lock().unwrap() = Some(data.clone());
    Some(data)
}

pub(super) fn can_reload_current_track(state: &AudioState) -> bool {
    state.source_bytes.lock().unwrap().is_some()
        || state
            .stream_final_path
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|path| path.is_file())
}

pub fn reload_current_track(state: &AudioState) -> Result<(), String> {
    suppress_ended_temporarily(state);
    state.wake_output();
    let generation = state.load_gen.load(Ordering::Relaxed);
    let bytes = source_bytes_or_cached(state);
    let Some(bytes) = bytes else {
        return Ok(());
    };

    let (was_paused, song_pos) = {
        let player = state.player.lock().unwrap();
        let Some(player) = player.as_ref() else {
            return Ok(());
        };
        end_glide(state, Some(player));
        // Use the tracked song position (not get_pos() which returns wall-clock time)
        // so we seek to the correct content position even at non-1x playback rates.
        let song_pos = *state.song_pos_secs.lock().unwrap();
        (player.is_paused(), song_pos)
    };

    let mixer = state.mixer.lock().unwrap().clone();
    let vol = *state.volume.lock().unwrap();
    let normalization_gain = state.normalization_gain.lock().unwrap().clone();
    let (new_player, _) = create_player_from_bytes(
        &bytes,
        &mixer,
        vol,
        normalization_gain,
        was_paused,
        state.eq_params.clone(),
        state.analyser_buffer.clone(),
    )?;
    // Seek before applying the rate: the new player is still at 1x, so wall time == song time.
    let wall_pos = if song_pos > 0.0 {
        seek_new_player(&new_player, song_pos).unwrap_or(0.0)
    } else {
        0.0
    };
    apply_current_rate(state, &new_player);
    if !replace_player(state, new_player, generation) {
        return Ok(());
    }
    // After reload+seek, reset wall-clock base to match the new player's get_pos().
    *state.last_wall_pos_secs.lock().unwrap() = wall_pos;
    state.has_track.store(true, Ordering::Relaxed);
    state.ended_notified.store(false, Ordering::Relaxed);
    state.device_error.store(false, Ordering::Relaxed);

    Ok(())
}

/// Puts the rebuilt player of the same track in place; false when another track came meanwhile.
fn replace_player(state: &AudioState, new_player: Player, generation: u64) -> bool {
    let mut player = state.player.lock().unwrap();
    if state.load_gen.load(Ordering::Relaxed) != generation {
        new_player.stop();
        return false;
    }
    if let Some(old) = player.take() {
        forget_next(state);
        // Paused or resumed while the new player was being built.
        if old.is_paused() {
            new_player.pause();
        } else {
            new_player.play();
        }
        old.stop();
    }
    *player = Some(new_player);
    true
}

pub async fn load_file(
    path: String,
    analysis_dir: Option<PathBuf>,
    cache_key: Option<String>,
    start_paused: bool,
    state: State<'_, AudioState>,
) -> Result<AudioLoadResult, String> {
    let generation = state.load_gen.fetch_add(1, Ordering::Relaxed) + 1;

    let bytes = task::spawn_blocking({
        let path = path.clone();
        move || std::fs::read(&path).map_err(|e| format!("Failed to read {}: {}", path, e))
    })
    .await
    .map_err(|e| format!("audio file read task failed: {e}"))??;

    if state.load_gen.load(Ordering::Relaxed) != generation {
        return Ok(AudioLoadResult {
            duration_secs: None,
        });
    }

    let mixer = state.mixer.lock().unwrap().clone();
    let vol = starting_volume(&state);
    let bytes: Arc<[u8]> = Arc::from(bytes);
    let gain =
        first_gain(&state, analysis_dir.as_deref(), cache_key, bytes.len() as u64);
    let (bytes, new_player, duration_secs) = build_player_from_bytes(
        bytes,
        mixer,
        vol,
        gain.clone(),
        start_paused,
        state.eq_params.clone(),
        state.analyser_buffer.clone(),
    )
    .await?;

    suppress_ended_temporarily(&state);
    let started = commit_loaded_track(
        &state,
        Some(bytes),
        new_player,
        gain,
        generation,
    );
    Ok(AudioLoadResult {
        duration_secs: duration_secs.filter(|_| started),
    })
}

/// Opens a song ahead and puts it right behind the playing one, so that an album goes on without a
/// pause. False when it cannot stand there; it is then loaded after the end, like any other.
pub async fn set_next(
    path: String,
    analysis_dir: Option<PathBuf>,
    cache_key: String,
    state: &AudioState,
) -> Result<bool, String> {
    let wish = forget_next(state);
    let generation = state.load_gen.load(Ordering::Relaxed);
    let bytes = task::spawn_blocking(move || {
        std::fs::read(&path).map_err(|e| format!("Failed to read {path}: {e}"))
    })
    .await
    .map_err(|e| format!("audio file read task failed: {e}"))??;
    let bytes: Arc<[u8]> = Arc::from(bytes);
    let gain =
        first_gain(state, analysis_dir.as_deref(), Some(cache_key), bytes.len() as u64);
    let song = task::spawn_blocking({
        let bytes = bytes.clone();
        let gain = gain.clone();
        let before = state.normalization_gain.lock().unwrap().get();
        let eq = state.eq_params.clone();
        let analyser = state.analyser_buffer.clone();
        move || open_bytes(&bytes, gain, Some(before), eq, analyser)
    })
    .await
    .map_err(|e| format!("audio decode task failed: {e}"))??;

    let player = state.player.lock().unwrap();
    if state.load_gen.load(Ordering::Relaxed) != generation
        || state.next_gen.load(Ordering::Relaxed) != wish
    {
        return Ok(false);
    }
    // After the end the page already loads the next song itself.
    let Some(place) = player.as_ref().filter(|p| !p.empty()).and_then(|p| p.put_behind(song.sound))
    else {
        return Ok(false);
    };
    *state.next_song.lock().unwrap() = Some(NextSong {
        place,
        bytes,
        gain,
        duration_secs: song.duration_secs,
        from_secs: song.from_secs,
        generation,
    });
    Ok(true)
}

/// The song that stands ready will not be played. Returns the number of this wish.
pub fn forget_next(state: &AudioState) -> u64 {
    if let Some(next) = state.next_song.lock().unwrap().take() {
        next.place.call_off();
    }
    state.next_gen.fetch_add(1, Ordering::Relaxed) + 1
}

/// Changes over to the song that stood ready, once it has begun.
pub fn advance(state: &AudioState) -> Option<Advanced> {
    let mut player = state.player.lock().unwrap();
    let next = state.next_song.lock().unwrap().take_if(|next| next.place.began())?;
    // Another song was asked for meanwhile, or the output was changed: that goes on instead.
    state
        .load_gen
        .compare_exchange(
            next.generation,
            next.generation + 1,
            Ordering::Relaxed,
            Ordering::Relaxed,
        )
        .ok()?;
    player.as_mut()?.go_on_with(&next.place);
    let key = next.gain.key.clone();
    *state.stream_final_path.lock().unwrap() = None;
    *state.source_bytes.lock().unwrap() = Some(next.bytes);
    *state.normalization_gain.lock().unwrap() = next.gain;
    *state.song_pos_secs.lock().unwrap() = next.from_secs;
    *state.last_wall_pos_secs.lock().unwrap() = 0.0;
    Some(Advanced {
        key,
        duration_secs: next.duration_secs,
    })
}

/// Bytes needed before playback starts from a still-downloading file.
const STREAM_START_BYTES: u64 = 160 * 1024;

/// Start playing a track whose download is in progress (see `track_cache::live`).
/// Returns `streaming: false` when there is nothing to stream (no live download within
/// `wait_ms`, or it already finished) — the caller then loads the cached file normally.
pub async fn load_stream(
    urn: String,
    analysis_dir: Option<PathBuf>,
    start_paused: bool,
    wait_ms: u64,
    state: State<'_, AudioState>,
) -> Result<StreamLoadResult, String> {
    let generation = state.load_gen.fetch_add(1, Ordering::Relaxed) + 1;
    let not_streaming = StreamLoadResult {
        streaming: false,
        duration_secs: None,
    };

    let mixer = state.mixer.lock().unwrap().clone();
    let vol = starting_volume(&state);
    let eq = state.eq_params.clone();
    let analyser = state.analyser_buffer.clone();
    // Wait (async) for the download to register and buffer enough bytes.
    let deadline = std::time::Instant::now() + Duration::from_millis(wait_ms);
    let live = loop {
        if state.load_gen.load(Ordering::Relaxed) != generation {
            return Ok(not_streaming);
        }
        // A finished/failed attempt may be followed by the next source registering a new
        // live download for the same URN, so just keep polling until the deadline.
        if let Some(l) = live::get(&urn).filter(|l| l.is_running()) {
            let total = l.total();
            if l.written() >= STREAM_START_BYTES || (total > 0 && l.written() >= total) {
                break l;
            }
        }
        if std::time::Instant::now() > deadline {
            return Ok(not_streaming);
        }
        tokio::time::sleep(Duration::from_millis(30)).await;
    };

    let final_path = live.final_path.clone();
    let gain = first_gain(&state, analysis_dir.as_deref(), Some(urn), live.total());
    let song_gain = gain.clone();
    let built = task::spawn_blocking(
        move || -> Result<(Player, Option<f64>), String> {
            let mut head = [0u8; 64];
            let head_len = {
                use std::io::Read;
                std::fs::File::open(&live.path)
                    .and_then(|mut f| f.read(&mut head))
                    .map_err(|e| format!("stream open: {e}"))?
            };
            let opus = is_ogg_opus(&head[..head_len]);
            let total = live.total();
            let reader =
                live::GrowingReader::open(live).map_err(|e| format!("stream open: {e}"))?;
            let skims = reader.skims();
            skims.store(&head[4..8] == b"ftyp", Ordering::Relaxed);
            let built = create_player_from_reader(
                reader,
                total,
                opus,
                &mixer,
                vol,
                song_gain,
                start_paused,
                eq,
                analyser,
            );
            skims.store(false, Ordering::Relaxed);
            built
        },
    )
    .await
    .map_err(|e| format!("stream task failed: {e}"))?;

    let Ok((new_player, duration_secs)) = built else {
        // Decoder couldn't start on the partial file — let the caller wait for the full file.
        return Ok(not_streaming);
    };
    suppress_ended_temporarily(&state);
    if !commit_loaded_track(&state, None, new_player, gain, generation) {
        return Ok(not_streaming);
    }
    *state.stream_final_path.lock().unwrap() = Some(final_path);
    Ok(StreamLoadResult {
        streaming: true,
        duration_secs,
    })
}

/// `fade_ms`: a paused track comes back from silence instead of starting with a jolt.
pub fn play(fade_ms: u64, state: &AudioState) {
    state.wake_output();
    // If the device errored (sleep/wake, headphone unplug), reconnect immediately
    // instead of waiting for stall detection (2s delay).
    if state.device_error.load(Ordering::Relaxed) {
        state
            .audio_tx
            .send(crate::audio::types::AudioThreadCmd::Reconnect)
            .ok();
    }
    // Always unpause so reload_current_track sees was_paused=false
    let guard = state.player.lock().unwrap();
    let Some(player) = guard.as_ref() else {
        return;
    };
    let pausing = {
        let glide = state.glide.lock().unwrap();
        glide.pausing && glide.alive.load(Ordering::Relaxed)
    };
    // Already sounding, or rising in a transition.
    if !pausing && !player.is_paused() {
        return;
    }
    let from = if pausing {
        share(state, player)
    } else {
        0.0
    };
    if fade_ms > 0 {
        player.set_volume(*state.volume.lock().unwrap() * from);
        glide(state, from, false, fade_ms, 0);
    } else {
        state.glide.lock().unwrap().alive.store(false, Ordering::Relaxed);
        player.set_volume(*state.volume.lock().unwrap());
    }
    player.play();
}

pub fn pause(fade_ms: u64, state: &AudioState) {
    silence_leaving(state);
    // The lock is held for moments only. A pause that gave up on it was lost: the button said
    // "paused" and the music went on.
    let guard = state.player.lock().unwrap();
    let Some(player) = guard.as_ref() else {
        return;
    };
    if fade_ms > 0 && !player.is_paused() && !player.empty() {
        glide(state, share(state, player), true, fade_ms, 0);
    } else {
        end_glide(state, None);
        player.pause();
    }
}

pub fn stop(fade_ms: u64, state: &AudioState) {
    state.has_track.store(false, Ordering::Relaxed);
    state.load_gen.fetch_add(1, Ordering::Relaxed);
    let old = {
        let mut guard = state.player.lock().unwrap();
        let old = guard.take();
        forget_next(state);
        end_glide(state, old.as_ref());
        old
    };
    state.handoff_fade_ms.store(0, Ordering::Relaxed);
    state.handoff_curve.store(0, Ordering::Relaxed);
    state.rise_ms.store(fade_ms, Ordering::Relaxed);
    // Tracks flicked through quickly: the first one goes on fading out under the silence.
    if fade_ms == 0 || old.is_some() {
        silence_leaving(state);
    }
    if let Some(old) = old {
        if fade_ms > 0 && !old.is_paused() && !old.empty() {
            fade_out_and_stop(old, fade_ms, 0, state);
        } else {
            old.stop();
        }
    }
    *state.source_bytes.lock().unwrap() = None;
}

/// `keep_fades`: the jump to the first sound of a track that is just rising.
pub fn seek(position: f64, keep_fades: bool, state: &AudioState) -> Result<(), String> {
    // The next song has just begun, and the page does not know yet: the place was in the last one.
    if state.next_song.lock().unwrap().as_ref().is_some_and(|next| next.place.began()) {
        return Ok(());
    }
    suppress_ended_temporarily(state);
    state.wake_output();
    let generation = state.load_gen.load(Ordering::Relaxed);
    if !keep_fades {
        silence_leaving(state);
        let guard = state.player.lock().unwrap();
        end_glide(state, guard.as_ref());
        if let Some(player) = guard.as_ref() {
            player.set_volume(*state.volume.lock().unwrap());
        }
    }
    let was_paused = state
        .player
        .lock()
        .unwrap()
        .as_ref()
        .map(|player| player.is_paused())
        .unwrap_or(false);

    // For position 0, recreate the player to avoid decoder state issues — unless the track
    // is still streaming (no complete bytes to rebuild from): then seek in place.
    let streaming = state.stream_final_path.lock().unwrap().is_some();
    if position > 0.0 || streaming {
        // The lock goes before the wait: a pause or the next song must not wait with it.
        let asked = state
            .player
            .lock()
            .unwrap()
            .as_ref()
            .map(|player| seek_song_pos(player, position));
        let sought = asked.map(|(answer, wall_pos)| (answer.wait(), wall_pos));
        if state.load_gen.load(Ordering::Relaxed) != generation {
            return Ok(());
        }
        match sought {
            Some((Seek::Done, wall_pos)) => {
                state.ended_notified.store(false, Ordering::Relaxed);
                // Re-anchor the song-position tracker: get_pos() now reports `wall_pos`.
                *state.song_pos_secs.lock().unwrap() = position;
                *state.last_wall_pos_secs.lock().unwrap() = wall_pos;
                return Ok(());
            }
            // Once the output is back the track is built anew, and goes on from this place.
            Some((Seek::Waits, _)) if can_reload_current_track(state) => {
                *state.song_pos_secs.lock().unwrap() = position;
                return Ok(());
            }
            // The page holds the place until the download is over, and asks again.
            Some((Seek::Waits, _)) => {
                return Err("The output takes no sound, and the track is still downloading".into());
            }
            Some((Seek::Refused(_), _)) | None => {}
        }
    }

    let Some(bytes) = source_bytes_or_cached(state) else {
        return Err("No source to reload for seek (still downloading)".into());
    };

    let mixer = state.mixer.lock().unwrap().clone();
    let vol = *state.volume.lock().unwrap();
    let normalization_gain = state.normalization_gain.lock().unwrap().clone();
    let (new_player, _) = create_player_from_bytes(
        &bytes,
        &mixer,
        vol,
        normalization_gain,
        was_paused,
        state.eq_params.clone(),
        state.analyser_buffer.clone(),
    )?;
    // Still at 1x here (the rate is applied below), so wall time == song time.
    let wall_pos = if position > 0.0 {
        seek_new_player(&new_player, position).map_err(|e| format!("Seek failed: {e}"))?
    } else {
        0.0
    };
    apply_current_rate(state, &new_player);
    if !replace_player(state, new_player, generation) {
        return Ok(());
    }
    // Reset song-position trackers for the rebuilt player.
    *state.song_pos_secs.lock().unwrap() = position;
    *state.last_wall_pos_secs.lock().unwrap() = wall_pos;
    state.ended_notified.store(false, Ordering::Relaxed);

    Ok(())
}

pub fn set_volume(volume: f64, state: &AudioState) {
    let vol = volume_to_rodio(volume);
    *state.volume.lock().unwrap() = vol;
    let player = state.player.lock().unwrap();
    // A gliding track takes the new value at its next step, and so does a leaving one.
    if state.glide.lock().unwrap().alive.load(Ordering::Relaxed) {
        return;
    }
    if let Some(player) = player.as_ref() {
        player.set_volume(vol);
    }
}

fn clamp_playback_rate(rate: f64) -> f32 {
    (rate.clamp(0.5, 2.0)) as f32
}

pub fn set_playback_rate(rate: f64, state: State<'_, AudioState>) {
    let value = clamp_playback_rate(rate);
    *state.playback_rate.lock().unwrap() = value;
    if let Some(ref player) = *state.player.lock().unwrap() {
        player.set_speed(value);
    }
}

pub fn set_eq(enabled: bool, gains: Vec<f64>, state: State<'_, AudioState>) {
    if let Ok(mut params) = state.eq_params.write() {
        params.enabled = enabled;
        for (index, &gain) in gains.iter().enumerate().take(EQ_BANDS) {
            params.gains[index] = gain.clamp(-12.0, 12.0);
        }
    }
}

pub fn set_normalization(enabled: bool, state: State<'_, AudioState>) {
    state
        .normalization_enabled
        .store(enabled, Ordering::Relaxed);
}

/// The whole of a song is measured. If it plays or comes next, it goes over to the gain that was found.
pub fn even_out(key: &str, gain: f32, state: &AudioState) {
    if !state.normalization_enabled.load(Ordering::Relaxed) {
        return;
    }
    let playing = state.normalization_gain.lock().unwrap().clone();
    let next = state.next_song.lock().unwrap().as_ref().map(|next| next.gain.clone());
    for song in [Some(playing), next].into_iter().flatten() {
        if song.key.as_deref() == Some(key) {
            song.set(gain);
        }
    }
}

pub fn set_metadata(
    title: String,
    artist: String,
    cover_url: Option<String>,
    duration_secs: f64,
    state: State<'_, AudioState>,
) {
    if let Some(tx) = state.media_tx.lock().unwrap().as_ref() {
        tx.send(MediaCmd::SetMetadata {
            title,
            artist,
            cover_url,
            duration_secs,
        })
        .ok();
    }
}

pub fn set_playback_state(playing: bool, state: State<'_, AudioState>) {
    if let Some(tx) = state.media_tx.lock().unwrap().as_ref() {
        tx.send(MediaCmd::SetPlaying(playing)).ok();
    }
}

pub fn set_media_position(position: f64, state: State<'_, AudioState>) {
    if let Some(tx) = state.media_tx.lock().unwrap().as_ref() {
        tx.send(MediaCmd::SetPosition(position)).ok();
    }
}

pub async fn save_track_to_path(cache_path: String, dest_path: String) -> Result<String, String> {
    tokio::fs::copy(&cache_path, &dest_path)
        .await
        .map_err(|e| format!("Copy failed: {}", e))?;
    Ok(dest_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::num::{NonZeroU16, NonZeroU32};
    use std::sync::Mutex;
    use std::time::Instant;

    fn state() -> AudioState {
        let (tx, _rx) = std::sync::mpsc::channel();
        let (mixer, _output) = crate::audio::mixer::mixer(NonZeroU16::MIN, NonZeroU32::new(8_000).unwrap());
        let state = crate::audio::state::state_for_output(
            Arc::new(Mutex::new(mixer)),
            tx,
            Arc::default(),
            Arc::default(),
        );
        *state.volume.lock().unwrap() = 0.5;
        state
    }

    /// A track that never ends, with the volume it was built with.
    fn track(state: &AudioState) -> Player {
        let silence = rodio::source::Zero::new(NonZeroU16::MIN, NonZeroU32::new(8_000).unwrap());
        let mixer = state.mixer.lock().unwrap();
        mixer.play(silence, starting_volume(state), false)
    }

    fn volume(state: &AudioState) -> f32 {
        state.player.lock().unwrap().as_ref().unwrap().volume()
    }

    fn wait_for(what: impl Fn() -> bool) -> bool {
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(3) {
            if what() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        false
    }

    #[test]
    fn only_the_song_that_was_measured_changes_its_loudness() {
        let state = state();
        let gain = || state.normalization_gain.lock().unwrap().get();
        let song = SongGain::new(Some("one".into()), 0.56);
        assert!(commit_loaded_track(&state, None, track(&state), song, 0));
        even_out("another", 0.3, &state);
        assert_eq!(gain(), 0.56);
        even_out("one", 0.4, &state);
        assert_eq!(gain(), 0.4);
        state.normalization_enabled.store(false, Ordering::Relaxed);
        even_out("one", 0.3, &state);
        assert_eq!(gain(), 0.4);
    }

    #[test]
    fn the_next_track_rises_to_the_volume_without_the_window() {
        let state = state();
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        assert_eq!(volume(&state), 0.5);
        state.handoff_fade_ms.store(200, Ordering::Relaxed);
        state.rise_ms.store(200, Ordering::Relaxed);
        let next = track(&state);
        assert_eq!(next.volume(), 0.0);
        assert!(commit_loaded_track(&state, None, next, SongGain::default(), 0));
        assert!(volume(&state) < 0.2);
        // The listener turns the sound down meanwhile.
        *state.volume.lock().unwrap() = 0.3;
        assert!(wait_for(|| volume(&state) == 0.3));
        assert!(wait_for(|| !state.glide.lock().unwrap().alive.load(Ordering::Relaxed)));
    }

    #[test]
    fn without_a_leaving_track_the_next_one_starts_at_full_volume() {
        let state = state();
        state.handoff_fade_ms.store(5_000, Ordering::Relaxed);
        state.rise_ms.store(200, Ordering::Relaxed);
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        assert_eq!(volume(&state), 0.5);
    }

    fn paused(state: &AudioState) -> bool {
        state.player.lock().unwrap().as_ref().unwrap().is_paused()
    }

    #[test]
    fn a_pause_fades_out_and_play_brings_the_sound_back() {
        let state = state();
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        pause(100, &state);
        assert!(!paused(&state));
        assert!(wait_for(|| paused(&state)));
        assert_eq!(volume(&state), 0.0);
        play(100, &state);
        assert!(!paused(&state));
        assert!(wait_for(|| volume(&state) == 0.5));
        // Pressed twice in a row: the pause that had begun does not come after all.
        pause(200, &state);
        std::thread::sleep(Duration::from_millis(40));
        play(200, &state);
        std::thread::sleep(Duration::from_millis(400));
        assert!(!paused(&state));
        assert_eq!(volume(&state), 0.5);
        pause(0, &state);
        assert!(paused(&state));
    }

    #[test]
    fn switching_by_hand_fades_one_track_out_and_raises_the_other() {
        let state = state();
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        stop(200, &state);
        assert!(state.player.lock().unwrap().is_none());
        // The thread of the leaving track holds a share of this counter.
        assert_eq!(Arc::strong_count(&state.leaving_gen), 2);
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 1));
        assert!(volume(&state) < 0.3);
        assert_eq!(Arc::strong_count(&state.leaving_gen), 2);
        // `play` after the load must not cut the rise short.
        play(200, &state);
        assert!(volume(&state) < 0.4);
        assert!(wait_for(|| volume(&state) == 0.5));
        assert!(wait_for(|| Arc::strong_count(&state.leaving_gen) == 1));
    }

    #[test]
    fn a_track_that_comes_late_does_not_replace_the_chosen_one() {
        let state = state();
        state.load_gen.store(2, Ordering::Relaxed);
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 2));
        let late = track(&state);
        late.set_volume(0.9);
        assert!(!commit_loaded_track(&state, None, late, SongGain::default(), 1));
        assert_eq!(volume(&state), 0.5);
        assert!(!replace_player(&state, track(&state), 1));
    }

    /// A loud track and the output it goes to. The next ones are silent: only the loud one is heard.
    fn heard() -> (AudioState, impl FnMut() -> f32) {
        let state = state();
        let rate = NonZeroU32::new(8_000).unwrap();
        let (mixer, mut output) = crate::audio::mixer::mixer(NonZeroU16::MIN, rate);
        let tone = rodio::buffer::SamplesBuffer::new(NonZeroU16::MIN, rate, vec![0.5; 800_000]);
        let loud = mixer.play(tone, 0.5, false);
        *state.mixer.lock().unwrap() = mixer;
        assert!(commit_loaded_track(&state, None, loud, SongGain::default(), 0));
        // A moment for the fade to set the volume, and the sound after it.
        let listen = move || {
            std::thread::sleep(Duration::from_millis(30));
            (0..400).fold(0.0, |_, _| output.sample())
        };
        (state, listen)
    }

    #[test]
    fn the_volume_acts_on_the_leaving_track_too() {
        let (state, mut listen) = heard();
        assert!(listen() > 0.2);
        // The next track is on its way, and may be for a while.
        state.handoff_fade_ms.store(10_000, Ordering::Relaxed);
        state.rise_ms.store(10_000, Ordering::Relaxed);
        set_volume(0.0, &state);
        assert_eq!(listen(), 0.0, "muted before the transition");
        // Muted when the transition begins, and heard again in the middle of it.
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        assert_eq!(listen(), 0.0);
        set_volume(50.0, &state);
        assert!(listen() > 0.2, "it comes back");
        set_volume(0.0, &state);
        assert_eq!(listen(), 0.0, "muted in the transition");
        set_volume(25.0, &state);
        let quiet = listen();
        assert!(quiet > 0.1 && quiet < 0.15, "{quiet}");
    }

    #[test]
    fn mute_silences_a_track_that_was_skipped_by_hand() {
        let (state, mut listen) = heard();
        stop(10_000, &state);
        assert!(listen() > 0.2);
        set_volume(0.0, &state);
        assert_eq!(listen(), 0.0);
    }

    #[test]
    fn ending_the_transition_silences_the_leaving_track() {
        let state = state();
        let leaving = state.leaving_gen.clone();
        let old = track(&state);
        let started = Instant::now();
        fade_out_and_stop(old, 10_000, 0, &state);
        assert_eq!(Arc::strong_count(&leaving), 3);
        silence_leaving(&state);
        assert!(wait_for(|| Arc::strong_count(&leaving) == 2));
        assert!(started.elapsed() < Duration::from_secs(2));
    }

    /// A short song that plays, one of the same kind behind it, and the output they go to.
    fn album() -> (AudioState, crate::audio::mixer::MixerOutput) {
        let state = state();
        let rate = NonZeroU32::new(8_000).unwrap();
        let (mixer, mut output) = crate::audio::mixer::mixer(NonZeroU16::MIN, rate);
        let song = |samples| rodio::source::Zero::new_samples(NonZeroU16::MIN, rate, samples);
        let playing = mixer.play(song(800), 0.5, false);
        *state.mixer.lock().unwrap() = mixer;
        let one = SongGain::new(Some("one".into()), 0.5);
        assert!(commit_loaded_track(&state, None, playing, one, 0));
        *state.stream_final_path.lock().unwrap() = Some("one".into());
        *state.song_pos_secs.lock().unwrap() = 0.1;
        let place = state.player.lock().unwrap().as_ref().unwrap().put_behind(song(80_000));
        *state.next_song.lock().unwrap() = Some(NextSong {
            place: place.unwrap(),
            bytes: Arc::from([7u8]),
            gain: SongGain::new(Some("two".into()), 0.5),
            duration_secs: Some(10.0),
            from_secs: 0.04,
            generation: 0,
        });
        output.sample();
        (state, output)
    }

    fn play_on(output: &mut crate::audio::mixer::MixerOutput) {
        for _ in 0..1_600 {
            output.sample();
        }
    }

    #[test]
    fn the_state_changes_over_once_the_next_song_has_begun() {
        let (state, mut output) = album();
        assert!(advance(&state).is_none());
        // Measured while it waits.
        even_out("two", 0.4, &state);
        play_on(&mut output);
        // The page does not know yet, and still means the song before.
        seek(0.05, false, &state).unwrap();
        let now = advance(&state).expect("the next song plays");
        assert_eq!((now.key.as_deref(), now.duration_secs), (Some("two"), Some(10.0)));
        assert_eq!(state.source_bytes.lock().unwrap().as_deref(), Some(&[7u8][..]));
        assert!(state.stream_final_path.lock().unwrap().is_none());
        assert_eq!(state.normalization_gain.lock().unwrap().get(), 0.4);
        assert_eq!(*state.song_pos_secs.lock().unwrap(), 0.04);
        // What still loads for the song before comes too late.
        assert_eq!(state.load_gen.load(Ordering::Relaxed), 1);
        assert!(advance(&state).is_none());
    }

    /// One second of a mono WAV file.
    fn recording(rate: u32) -> Vec<u8> {
        let bytes = rate * 2;
        let mut wav = b"RIFF".to_vec();
        wav.extend((36 + bytes).to_le_bytes());
        wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        wav.extend(rate.to_le_bytes());
        wav.extend(bytes.to_le_bytes());
        wav.extend(b"\x02\0\x10\0data");
        wav.extend(bytes.to_le_bytes());
        wav.resize(44 + bytes as usize, 0);
        wav
    }

    #[test]
    fn a_song_from_the_disk_stands_behind_when_it_fits() {
        let dir = std::env::temp_dir();
        for (rate, fits) in [(8_000, true), (11_025, false)] {
            let path = dir.join(format!("set-next-{}-{rate}.wav", std::process::id()));
            std::fs::write(&path, recording(rate)).unwrap();
            let (state, mut output) = album();
            let path = path.to_string_lossy().into_owned();
            let asked = set_next(path.clone(), None, "three".into(), &state);
            assert_eq!(tauri::async_runtime::block_on(asked), Ok(fits));
            std::fs::remove_file(path).unwrap();
            play_on(&mut output);
            let key = advance(&state).and_then(|now| now.key);
            assert_eq!(key.as_deref(), fits.then_some("three"));
            // Without one the player ends, and the page loads the next song itself.
            assert_eq!(state.player.lock().unwrap().as_ref().unwrap().empty(), !fits);
        }
        let (state, _output) = album();
        let missing = set_next("nowhere.wav".into(), None, "three".into(), &state);
        assert!(tauri::async_runtime::block_on(missing).is_err());
    }

    #[test]
    fn another_wish_takes_the_place_of_the_next_song() {
        let (state, mut output) = album();
        forget_next(&state);
        play_on(&mut output);
        assert!(state.player.lock().unwrap().as_ref().unwrap().empty());
        assert!(advance(&state).is_none());

        // Another song already loads when this one begins.
        let (state, mut output) = album();
        state.load_gen.store(1, Ordering::Relaxed);
        play_on(&mut output);
        assert!(advance(&state).is_none());
        assert_eq!(state.normalization_gain.lock().unwrap().key.as_deref(), Some("one"));

        let (state, _output) = album();
        stop(0, &state);
        assert!(state.next_song.lock().unwrap().is_none());
    }

    /// Headphones pulled out, a computer that has just woken up: nobody takes the sound.
    #[test]
    fn a_seek_waits_neither_for_ever_nor_with_the_player_locked() {
        let state = Arc::new(state());
        assert!(commit_loaded_track(&state, None, track(&state), SongGain::default(), 0));
        *state.source_bytes.lock().unwrap() = Some(Arc::from([0u8]));
        let seeking = std::thread::spawn({
            let state = state.clone();
            move || seek(30.0, false, &state)
        });
        std::thread::sleep(Duration::from_millis(50));
        assert!(state.player.try_lock().is_ok(), "a pause has to wait");
        assert!(wait_for(|| seeking.is_finished()), "the seek still waits");
        seeking.join().unwrap().unwrap();
        assert_eq!(*state.song_pos_secs.lock().unwrap(), 30.0);
    }
}
