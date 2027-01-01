use tauri::{AppHandle, Manager, State};

use crate::audio::device;
use crate::audio::engine;
use crate::audio::lyric_fit::{self, Fit, Place, Times, Told};
use crate::audio::state::AudioState;
use crate::audio::timing;
use crate::audio::types::{AudioLoadResult, AudioSink, StreamLoadResult};

/// What was found out about the sound of each song, see `analysis`.
fn analysis_dir(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_cache_dir().ok()?.join("audio-analysis"))
}

#[tauri::command]
pub async fn audio_load_file(
    path: String,
    cache_key: Option<String>,
    start_paused: bool,
    app: AppHandle,
    state: State<'_, AudioState>,
) -> Result<AudioLoadResult, String> {
    engine::load_file(
        path,
        analysis_dir(&app),
        cache_key,
        start_paused,
        state,
    )
    .await
}

#[tauri::command]
pub async fn audio_set_next(
    path: String,
    cache_key: String,
    app: AppHandle,
    state: State<'_, AudioState>,
) -> Result<bool, String> {
    engine::set_next(path, analysis_dir(&app), cache_key, &state).await
}

#[tauri::command]
pub fn audio_clear_next(state: State<'_, AudioState>) {
    engine::forget_next(&state);
}

/// Silence at the edges and the ending fade-out of an audio file (cached per file).
/// `cached_only`: return only an existing result, never decode (safe right before playback).
#[tauri::command]
pub async fn audio_analyze_track(
    path: String,
    cache_key: String,
    cached_only: Option<bool>,
    app: AppHandle,
) -> Result<Option<crate::audio::analysis::TrackAnalysis>, String> {
    let dir = analysis_dir(&app).ok_or("no cache folder")?;
    let cached_only = cached_only.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let analysis = crate::audio::analysis::analyze_file(
            std::path::Path::new(&path),
            &cache_key,
            &dir,
            cached_only,
        )?;
        if let Some(analysis) = &analysis {
            engine::even_out(&cache_key, analysis.loudness.gain(), &app.state::<AudioState>());
        }
        Ok(analysis)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Where the lines of a text are sung in this file; None when the sound does not tell.
/// `made_for`: length of the recording the text was timed to; `repaced`: this one is sped up or slowed.
#[tauri::command]
pub async fn audio_fit_lyrics(
    path: String,
    times: Times,
    made_for: Option<f64>,
    repaced: bool,
    told: Vec<Told>,
) -> Result<Option<Fit>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let heard = lyric_fit::hear(std::path::Path::new(&path))?;
        Ok(heard.and_then(|swells| swells.fit(&times, made_for, repaced, &told)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Where a text may belong in this file, looked for far and at any pace, the best place first.
/// `taps`: lines the listener has marked, as pairs of the line's own time and when it was heard.
/// `told`: places that are known from elsewhere.
#[tauri::command]
pub async fn audio_place_lyrics(
    path: String,
    times: Times,
    taps: Vec<(f64, f64)>,
    told: Vec<Told>,
) -> Result<Vec<Place>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let heard = lyric_fit::hear(std::path::Path::new(&path))?;
        Ok(heard.map_or_else(Vec::new, |swells| swells.places(&times, &taps, &told)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn audio_load_stream(
    urn: String,
    start_paused: bool,
    wait_ms: Option<u64>,
    app: AppHandle,
    state: State<'_, AudioState>,
) -> Result<StreamLoadResult, String> {
    engine::load_stream(
        urn,
        analysis_dir(&app),
        start_paused,
        wait_ms.unwrap_or(15_000),
        state,
    )
    .await
}

#[tauri::command]
pub fn audio_play(fade_ms: Option<u64>, state: State<'_, AudioState>) {
    engine::play(fade_ms.unwrap_or(0), &state);
}

#[tauri::command]
pub fn audio_pause(fade_ms: Option<u64>, state: State<'_, AudioState>) {
    engine::pause(fade_ms.unwrap_or(0), &state);
}

/// With `fade_ms` the track fades out, and the next one rises over the same time.
#[tauri::command]
pub fn audio_stop(fade_ms: Option<u64>, state: State<'_, AudioState>) {
    engine::stop(fade_ms.unwrap_or(0), &state);
}

#[tauri::command]
pub fn audio_seek(
    position: f64,
    keep_fades: Option<bool>,
    state: State<'_, AudioState>,
) -> Result<(), String> {
    engine::seek(position, keep_fades.unwrap_or(false), &state)
}

#[tauri::command]
pub fn audio_set_volume(volume: f64, state: State<'_, AudioState>) {
    engine::set_volume(volume, &state);
}

/// Arms an overlapping crossfade for the next track load (one-shot).
#[tauri::command]
pub fn audio_set_handoff_fade(ms: u64, curve: u8, state: State<'_, AudioState>) {
    state
        .rise_ms
        .store(ms.min(20_000), std::sync::atomic::Ordering::Relaxed);
    state
        .handoff_fade_ms
        .store(ms.min(20_000), std::sync::atomic::Ordering::Relaxed);
    state
        .handoff_curve
        .store(curve, std::sync::atomic::Ordering::Relaxed);
}

#[tauri::command]
pub fn audio_set_analyser(enabled: bool, state: State<'_, AudioState>) {
    state
        .analyser_buffer
        .enabled
        .store(enabled, std::sync::atomic::Ordering::Relaxed);
}

#[tauri::command]
pub fn audio_set_playback_rate(rate: f64, state: State<'_, AudioState>) {
    engine::set_playback_rate(rate, state);
}

#[tauri::command]
pub fn audio_set_eq(enabled: bool, gains: Vec<f64>, state: State<'_, AudioState>) {
    engine::set_eq(enabled, gains, state);
}

#[tauri::command]
pub fn audio_set_normalization(enabled: bool, state: State<'_, AudioState>) {
    engine::set_normalization(enabled, state);
}

#[tauri::command]
pub fn audio_set_metadata(
    title: String,
    artist: String,
    cover_url: Option<String>,
    duration_secs: f64,
    state: State<'_, AudioState>,
) {
    engine::set_metadata(title, artist, cover_url, duration_secs, state);
}

#[tauri::command]
pub fn audio_set_playback_state(playing: bool, state: State<'_, AudioState>) {
    engine::set_playback_state(playing, state);
}

#[tauri::command]
pub fn audio_set_media_position(position: f64, state: State<'_, AudioState>) {
    engine::set_media_position(position, state);
}

#[tauri::command]
pub fn audio_list_devices() -> Vec<AudioSink> {
    device::list_devices()
}

#[tauri::command]
pub fn audio_switch_device(
    device_name: Option<String>,
    state: State<'_, AudioState>,
) -> Result<(), String> {
    device::switch_device(state, device_name)
}

#[tauri::command]
pub fn audio_set_follow_default_output(follow: bool, state: State<'_, AudioState>) {
    device::set_follow_default_output(state, follow);
}

#[tauri::command]
pub async fn save_track_to_path(cache_path: String, dest_path: String) -> Result<String, String> {
    engine::save_track_to_path(cache_path, dest_path).await
}

#[tauri::command]
pub fn audio_set_lyrics_timeline(
    lines: Vec<crate::audio::types::LyricsTimingLine>,
    state: State<'_, AudioState>,
) {
    timing::audio_set_lyrics_timeline(lines, state);
}

#[tauri::command]
pub fn audio_clear_lyrics_timeline(state: State<'_, AudioState>) {
    timing::audio_clear_lyrics_timeline(state);
}

