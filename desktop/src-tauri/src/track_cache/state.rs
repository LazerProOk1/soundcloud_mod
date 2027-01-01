use std::collections::HashMap;
use std::error::Error as _;
use std::future::Future;
use std::fs::{FileTimes, Metadata, OpenOptions};
use std::io::Read as _;
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::sync::Mutex as StdMutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::StreamExt;
use reqwest::{Client, StatusCode, Url};
use tauri::Emitter;
use tokio::fs::File;
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::sync::{Mutex, OnceCell, OwnedSemaphorePermit, Semaphore};

use crate::app::diagnostics::log_native;
use crate::network::outside::Outside;
use crate::shared::atomic_file;
use crate::track_cache::sc_anon::{AnonClient, AnonStream, SiteEntry, SiteList, Taste};

const MIN_AUDIO_SIZE: u64 = 8192;
const AUDIO_SNIFF_LEN: usize = 16;
const STREAM_WRITE_BUFFER_SIZE: usize = 256 * 1024;
const STORAGE_CONNECT_TIMEOUT_MS: u64 = 3_000;
const STORAGE_HEADERS_TIMEOUT_MS: u64 = 5_000;
/// The same when only a richer copy is at stake: a low one waits to be played.
const RICHER_HEADERS_TIMEOUT_MS: u64 = 2_500;
const STORAGE_COOLDOWN_SECS: u64 = 60;
const STORAGE_COOLDOWN_AFTER: u8 = 2;
const DOWNLOAD_CONNECT_TIMEOUT_MS: u64 = 4_000;
const DOWNLOAD_READ_TIMEOUT_SECS: u64 = 30; // per-chunk read timeout — enough for slow servers
const RETRY_DELAYS_MS: [u64; 2] = [300, 1_000]; // short backoff between retries
const MAX_PARALLEL_PRELOADS: usize = 3;
const MAX_PARALLEL_LIKES: usize = 4;
const CACHE_METADATA_EXT: &str = ".meta.json";
const PROGRESS_EMIT_STEP: f64 = 0.02;

/// Magic-byte validation for audio files
fn is_valid_audio(prefix: &[u8], total_size: u64) -> bool {
    total_size >= MIN_AUDIO_SIZE
        && (prefix.starts_with(b"ID3") // MP3
            || (prefix.len() >= 2 && prefix[0] == 0xff && prefix[1] & 0xe0 == 0xe0) // MPEG sync / ADTS
            || prefix.get(4..8) == Some(b"ftyp") // MP4/AAC
            || prefix.starts_with(b"OggS")
            || prefix.starts_with(b"RIFF")
            || prefix.starts_with(b"fLaC"))
}

/// Name of the codec by the first bytes of a file that `is_valid_audio` accepts.
fn codec_of(prefix: &[u8]) -> Option<&'static str> {
    match prefix {
        [0xff, second, ..] if second & 0xe0 == 0xe0 => {
            // An MPEG frame of "layer 0" is ADTS, the plain wrapping of AAC.
            Some(if second & 0x06 == 0 { "AAC" } else { "MP3" })
        }
        _ if prefix.starts_with(b"ID3") => Some("MP3"),
        _ if prefix.get(4..8) == Some(b"ftyp") => Some("AAC"),
        _ if prefix.starts_with(b"OggS") => Some("Opus"),
        _ if prefix.starts_with(b"RIFF") => Some("WAV"),
        _ if prefix.starts_with(b"fLaC") => Some("FLAC"),
        _ => None,
    }
}

/// The length in seconds that the beginning of an MP4 file tells; None for other files, and for
/// those that come in pieces and do not know it themselves.
fn told_secs(beginning: &[u8]) -> Option<f64> {
    let at = beginning.windows(4).take(256).position(|name| name == b"mvhd")? + 4;
    let number = |from: usize| Some(u32::from_be_bytes(*beginning.get(at + from..)?.first_chunk()?));
    let (scale, length) = match beginning.get(at)? {
        0 => (number(12)?, u64::from(number(16)?)),
        _ => (number(20)?, u64::from(number(24)?) << 32 | u64::from(number(28)?)),
    };
    (scale > 0 && length > 0).then(|| length as f64 / f64::from(scale))
}

/// Two copies of one recording differ in length by the silence an encoder adds.
const SAME_RECORDING_SECS: f64 = 3.0;

/// Whether a file is of another recording than the song. An artist may exchange the sound of an
/// upload, and the storage goes on to give the old one.
fn is_other_recording(beginning: &[u8], secs: Option<f64>) -> bool {
    let apart = secs.zip(told_secs(beginning)).map(|(song, file)| (song - file).abs());
    apart.is_some_and(|apart| apart > SAME_RECORDING_SECS)
}

/// SoundCloud's small copies are 96 kbit/s and less, the usual ones 160.
fn is_low_bitrate(bytes: u64, duration_ms: u64) -> bool {
    duration_ms > 0 && bytes * 8 / duration_ms < 120
}

fn urn_to_filename(urn: &str) -> String {
    format!("{}.audio", urn.replace(':', "_"))
}

fn filename_to_urn(filename: &str) -> Option<String> {
    let stripped = filename.strip_suffix(".audio")?;
    Some(stripped.replace('_', ":"))
}

fn is_audio_cache_file(path: &Path) -> bool {
    path.extension().and_then(|ext| ext.to_str()) == Some("audio")
}

fn cache_metadata_path(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}{}", path.display(), CACHE_METADATA_EXT))
}

fn remove_cache_metadata(path: &Path) {
    std::fs::remove_file(cache_metadata_path(path)).ok();
}

fn truncate_error_text(text: &str, max_chars: usize) -> String {
    let truncated: String = text.chars().take(max_chars).collect();
    if text.chars().count() > max_chars {
        format!("{}...", truncated.trim_end())
    } else {
        truncated
    }
}

fn extract_json_error(value: &serde_json::Value) -> Option<String> {
    if let Some(message) = value.get("message").and_then(|v| v.as_str()) {
        return Some(message.to_string());
    }
    if let Some(error) = value.get("error").and_then(|v| v.as_str()) {
        return Some(error.to_string());
    }
    if let Some(errors) = value.get("errors").and_then(|v| v.as_array()) {
        let parts = errors
            .iter()
            .filter_map(|entry| {
                entry
                    .get("error_message")
                    .and_then(|v| v.as_str())
                    .or_else(|| entry.get("message").and_then(|v| v.as_str()))
                    .or_else(|| entry.get("error").and_then(|v| v.as_str()))
                    .map(str::to_string)
            })
            .collect::<Vec<_>>();
        if !parts.is_empty() {
            return Some(parts.join("; "));
        }
    }
    None
}

fn normalize_error_body(body: &str) -> Option<String> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return None;
    }

    let compact = if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
        extract_json_error(&value).unwrap_or_else(|| value.to_string())
    } else {
        trimmed.to_string()
    };

    let single_line = compact.split_whitespace().collect::<Vec<_>>().join(" ");
    if single_line.is_empty() {
        None
    } else {
        Some(truncate_error_text(&single_line, 220))
    }
}

fn format_reqwest_error(err: reqwest::Error) -> String {
    let mut details = Vec::new();
    if err.is_timeout() {
        details.push("timeout".to_string());
    } else if err.is_connect() {
        details.push("connect".to_string());
    } else if err.is_redirect() {
        details.push("redirect".to_string());
    } else if err.is_body() {
        details.push("body".to_string());
    } else if err.is_decode() {
        details.push("decode".to_string());
    } else if err.is_request() {
        details.push("request".to_string());
    }

    if let Some(status) = err.status() {
        details.push(format!("HTTP {status}"));
    }

    let mut causes = Vec::new();
    let mut source = err.source();
    while let Some(next) = source {
        let text = next.to_string();
        if !text.is_empty() && !causes.iter().any(|existing| existing == &text) {
            causes.push(text);
        }
        source = next.source();
    }

    let mut message = err.without_url().to_string();
    if !details.is_empty() {
        message.push_str(&format!(" [{}]", details.join(", ")));
    }
    if !causes.is_empty() {
        message.push_str(&format!(": {}", causes.join(": ")));
    }
    message
}

/// Where a download puts its result for everybody who asked for the song.
type ActiveDownload = Arc<OnceCell<Result<PathBuf, String>>>;

/// Mirrors anon download bytes into a live `.part` file and reports progress.
struct AnonSink<'a> {
    urn: &'a str,
    app: Option<&'a tauri::AppHandle>,
    last_pct: std::sync::atomic::AtomicU64,
    file: StdMutex<Option<std::fs::File>>,
    live: Arc<super::live::LiveDownload>,
}

impl super::sc_anon::Sink for AnonSink<'_> {
    fn progress(&self, frac: f64) {
        let Some(app) = self.app else { return };
        let clamped = (0.05 + frac.clamp(0.0, 1.0) * 0.9).min(0.95);
        let pct = (clamped * 100.0) as u64;
        let prev = self.last_pct.load(Ordering::Relaxed);
        if pct >= prev + 2 {
            self.last_pct.store(pct, Ordering::Relaxed);
            let _ = app.emit(
                "track:download-progress",
                serde_json::json!({
                    "urn": self.urn, "downloaded": pct, "total": 100,
                    "progress": clamped, "source": "anon",
                }),
            );
        }
    }
    fn reset(&self) {
        use std::io::Seek;
        if let Ok(mut guard) = self.file.lock() {
            if let Some(f) = guard.as_mut() {
                let _ = f.set_len(0);
                let _ = f.seek(std::io::SeekFrom::Start(0));
            }
        }
        self.live.reset();
    }
    fn push(&self, bytes: &[u8]) {
        use std::io::Write;
        let Ok(mut guard) = self.file.lock() else {
            return;
        };
        let Some(f) = guard.as_mut() else { return };
        if f.write_all(bytes).is_ok() && f.flush().is_ok() {
            self.live.add(bytes.len() as u64);
        }
    }
}

#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadSource {
    Storage,
    Anon,
    Api,
    Youtube,
    Zaycev,
}

impl DownloadSource {
    fn label(self) -> &'static str {
        match self {
            Self::Storage => "storage",
            Self::Anon => "anon",
            Self::Api => "api",
            Self::Youtube => "youtube",
            Self::Zaycev => "zaycev",
        }
    }
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct TrackCacheMetadata {
    #[serde(default)]
    source: Option<DownloadSource>,
}

#[derive(Clone, serde::Serialize)]
pub struct TrackCacheEntry {
    pub path: String,
    /// Size of the file: with the length of the track it gives the real bitrate.
    pub bytes: u64,
    pub codec: Option<&'static str>,
    pub source: Option<&'static str>,
    /// Length of the sound, where the beginning of the file tells it.
    pub secs: Option<f64>,
}

impl TrackCacheEntry {
    fn from_path_and_meta(path: &Path, meta: Option<TrackCacheMetadata>) -> Self {
        let mut sniff = [0u8; 256];
        let file = std::fs::File::open(path).ok();
        let bytes = file.as_ref().and_then(|f| f.metadata().ok());
        let read = file.and_then(|mut f| f.read(&mut sniff).ok()).unwrap_or(0);
        Self {
            path: path.to_string_lossy().into_owned(),
            bytes: bytes.map(|m| m.len()).unwrap_or(0),
            codec: codec_of(&sniff[..read]),
            source: meta.and_then(|m| m.source.map(DownloadSource::label)),
            secs: told_secs(&sniff[..read]),
        }
    }
}

enum DownloadError {
    Fatal(String),
    Retryable(String),
}

/// A song did not fit on the disk. `cache_likes` clears it at the start and stops when it is set.
static DISK_FULL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// The window looks for these words in the error (`offline-download.ts`).
const DISK_FULL_TEXT: &str = "the disk is full";

fn is_disk_full(err: &std::io::Error) -> bool {
    use std::io::ErrorKind;
    matches!(err.kind(), ErrorKind::StorageFull | ErrorKind::QuotaExceeded)
}

/// The error of a song that could not be written to the cache.
fn write_failed(step: &str, err: &std::io::Error) -> DownloadError {
    if is_disk_full(err) {
        DISK_FULL.store(true, Ordering::Relaxed);
        return DownloadError::Fatal(format!("Cache {step} failed: {DISK_FULL_TEXT} ({err})"));
    }
    DownloadError::Fatal(format!("Cache {step} failed: {err}"))
}

/// What came of asking SoundCloud directly.
enum Direct {
    Saved(PathBuf),
    /// With the length of the song in seconds.
    OnlyLow(Option<f64>),
    Failed(Option<String>),
}

struct DownloadResult {
    path: PathBuf,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LikeCacheEntry {
    pub urn: String,
    pub urls: Vec<String>,
    #[serde(default, alias = "storage_urls")]
    pub storage_urls: Vec<String>,
    #[serde(default, alias = "session_id")]
    pub session_id: Option<String>,
    #[serde(default = "yes")]
    pub best: bool,
}

pub(super) fn yes() -> bool {
    true
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn host_of(url: &str) -> Option<String> {
    Url::parse(url).ok()?.host_str().map(str::to_string)
}

/// Convert a storage stream URL (`<base>/sq/<file>`) into a redirect URL
/// (`<base>/redirect/sq/<file>`) that 307s to a presigned S3 URL.
fn make_redirect_url(storage_url: &str) -> Option<String> {
    let mut parsed = Url::parse(storage_url).ok()?;
    let path = parsed.path().trim_start_matches('/').to_string();
    if path.is_empty() || path.starts_with("redirect/") {
        return None;
    }
    parsed.set_path(&format!("redirect/{path}"));
    Some(parsed.to_string())
}

fn dir_size(dir: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() && is_audio_cache_file(&entry.path()) {
                    total += meta.len();
                }
            }
        }
    }
    total
}

fn is_temp_cache_file(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
        return false;
    };
    name.ends_with(".part") || name.ends_with(".tmp")
}

fn is_valid_cached_file(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let Ok(meta) = file.metadata() else {
        return false;
    };
    if !meta.is_file() || meta.len() < MIN_AUDIO_SIZE {
        return false;
    }
    let mut sniff = [0u8; AUDIO_SNIFF_LEN];
    let n = file.read(&mut sniff).unwrap_or(0);
    is_valid_audio(&sniff[..n], meta.len())
}

/// True only when the file could be read and is definitely not valid audio.
/// Transient open errors (antivirus/indexer locks) must not count as corruption.
fn is_corrupt_cached_file(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let Ok(meta) = file.metadata() else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    if meta.len() < MIN_AUDIO_SIZE {
        return true;
    }
    let mut sniff = [0u8; AUDIO_SNIFF_LEN];
    match file.read(&mut sniff) {
        Ok(n) => !is_valid_audio(&sniff[..n], meta.len()),
        Err(_) => false,
    }
}

/// A song that cannot be opened now stays: another program may hold it for a moment.
fn remove_if_corrupt(path: &Path) -> bool {
    let corrupt = is_corrupt_cached_file(path);
    if corrupt {
        std::fs::remove_file(path).ok();
        remove_cache_metadata(path);
    }
    corrupt
}

fn mark_used(path: &Path) {
    let Ok(file) = OpenOptions::new().write(true).open(path) else {
        return;
    };
    let _ = file.set_times(FileTimes::new().set_accessed(SystemTime::now()));
}

fn last_used(meta: &Metadata) -> SystemTime {
    let accessed = meta.accessed().ok();
    let modified = meta.modified().ok();
    match (accessed, modified) {
        (Some(a), Some(b)) => a.max(b),
        (Some(a), None) | (None, Some(a)) => a,
        (None, None) => UNIX_EPOCH,
    }
}

fn sweep_temp_files(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut removed = 0u32;
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.metadata().map(|m| m.is_file()).unwrap_or(false)
            && is_temp_cache_file(&path)
            && std::fs::remove_file(&path).is_ok()
        {
            removed += 1;
        }
    }
    if removed > 0 {
        println!(
            "[TrackCache] swept {removed} leftover temp files in {}",
            dir.display()
        );
    }
}

fn clear_audio_dir(dir: &Path) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if entry.metadata().map(|m| m.is_file()).unwrap_or(false)
                && (is_audio_cache_file(&path) || is_temp_cache_file(&path))
            {
                std::fs::remove_file(&path).ok();
                remove_cache_metadata(&path);
            }
        }
    }
}

fn collect_cached_urns(
    dir: &Path,
    seen: &mut std::collections::HashSet<String>,
    out: &mut Vec<String>,
) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let Some(urn) = filename_to_urn(&name) else {
            continue;
        };
        let path = entry.path();
        if path.is_file() && !remove_if_corrupt(&path) && seen.insert(urn.clone()) {
            out.push(urn);
        }
    }
}

#[derive(Clone)]
pub struct TrackCacheState {
    pub audio_dir: PathBuf,
    pub liked_dir: PathBuf,
    pub client: Arc<Outside>,
    pub storage_client: Arc<Outside>,
    pub app_handle: Option<tauri::AppHandle>,
    active: Arc<Mutex<HashMap<String, ActiveDownload>>>,
    preload_limiter: Arc<Semaphore>,
    likes_limiter: Arc<Semaphore>,
    likes_running: Arc<std::sync::atomic::AtomicBool>,
    likes_cancel: Arc<std::sync::atomic::AtomicBool>,
    /// Per-host storage circuit breaker: host -> (consecutive_failures, epoch_secs).
    storage_cooldowns: Arc<StdMutex<HashMap<String, (u8, u64)>>>,
    anon: Arc<AnonClient>,
    /// Tracks for which a richer copy was looked for.
    improved: Arc<StdMutex<std::collections::HashSet<String>>>,
    /// Tracks thrown out of the protected folder as broken: a new copy goes back there.
    back_to_liked: Arc<StdMutex<std::collections::HashSet<String>>>,
}

pub fn init(audio_dir: PathBuf, liked_dir: PathBuf) -> TrackCacheState {
    sweep_temp_files(&audio_dir);
    sweep_temp_files(&liked_dir);

    let client = Arc::new(Outside::new(|| {
        Client::builder()
            .redirect(reqwest::redirect::Policy::limited(10))
            .tcp_nodelay(true)
            .pool_max_idle_per_host(16)
            .connect_timeout(Duration::from_millis(DOWNLOAD_CONNECT_TIMEOUT_MS))
            .read_timeout(Duration::from_secs(DOWNLOAD_READ_TIMEOUT_SECS))
    }));

    let storage_client = Arc::new(Outside::new(|| {
        Client::builder()
            .redirect(reqwest::redirect::Policy::limited(10))
            .tcp_nodelay(true)
            .pool_max_idle_per_host(4)
            .connect_timeout(Duration::from_millis(STORAGE_CONNECT_TIMEOUT_MS))
            .read_timeout(Duration::from_secs(DOWNLOAD_READ_TIMEOUT_SECS))
    }));

    let anon = Arc::new(AnonClient::new(client.clone()));

    TrackCacheState {
        audio_dir,
        liked_dir,
        client,
        storage_client,
        app_handle: None,
        active: Arc::new(Mutex::new(HashMap::new())),
        preload_limiter: Arc::new(Semaphore::new(MAX_PARALLEL_PRELOADS)),
        likes_limiter: Arc::new(Semaphore::new(MAX_PARALLEL_LIKES)),
        likes_running: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        likes_cancel: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        storage_cooldowns: Arc::new(StdMutex::new(HashMap::new())),
        improved: Default::default(),
        back_to_liked: Default::default(),
        anon,
    }
}

fn temp_file_path(target_dir: &Path, urn: &str) -> PathBuf {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    target_dir.join(format!("{}.{}.part", urn_to_filename(urn), nonce))
}

async fn cleanup_temp_file(path: &Path) {
    tokio::fs::remove_file(path).await.ok();
}

fn read_cache_metadata(path: &Path) -> Option<TrackCacheMetadata> {
    let raw = std::fs::read_to_string(cache_metadata_path(path)).ok()?;
    serde_json::from_str(&raw).ok()
}

async fn write_cache_metadata(path: &Path, meta: &TrackCacheMetadata) {
    let raw = match serde_json::to_vec(meta) {
        Ok(raw) => raw,
        Err(_) => return,
    };

    atomic_file::write(&cache_metadata_path(path), &raw)
        .await
        .ok();
}

/// Size of one ranged request in [`fetch_in_ranges`].
const RANGE_CHUNK: u64 = 4 * 1024 * 1024;

/// YouTube throttles one long GET of a media URL to about playback speed, so a track sat at
/// 1-5% for minutes. Ranged requests of a few MB each are served at full speed (what yt-dlp's
/// `--http-chunk-size` does). The chunks are joined into one response, so the cache writer,
/// its progress and play-while-downloading work unchanged.
async fn fetch_in_ranges(client: &Client, url: &str) -> Result<reqwest::Response, String> {
    use futures_util::{StreamExt, TryStreamExt};
    use reqwest::header::{CONTENT_LENGTH, CONTENT_RANGE, RANGE};
    type Fault = Box<dyn std::error::Error + Send + Sync>;

    let first = client
        .get(url)
        .header(RANGE, format!("bytes=0-{}", RANGE_CHUNK - 1))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?;
    // "bytes 0-4194303/5832119" → the full size. No range support: the body is the whole file.
    let Some(total) = first
        .headers()
        .get(CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.rsplit('/').next())
        .and_then(|v| v.parse::<u64>().ok())
    else {
        return Ok(first);
    };

    let (client, url) = (client.clone(), url.to_string());
    let rest = futures_util::stream::unfold(RANGE_CHUNK, move |start| {
        let (client, url) = (client.clone(), url.clone());
        async move {
            if start >= total {
                return None;
            }
            let end = (start + RANGE_CHUNK - 1).min(total - 1);
            let part = client
                .get(&url)
                .header(RANGE, format!("bytes={start}-{end}"))
                .send()
                .await
                .and_then(|r| r.error_for_status());
            match part {
                Ok(r) if r.status() == StatusCode::PARTIAL_CONTENT => {
                    Some((Ok(r.bytes_stream().map_err(Fault::from)), end + 1))
                }
                // Stop after the error; the writer fails the download. The whole file in place of a
                // part is an error too: it would be put behind the beginning that is already here.
                Ok(_) => Some((Err(Fault::from("the whole file came instead of a part")), total)),
                Err(e) => Some((Err(Fault::from(e)), total)),
            }
        }
    })
    .try_flatten();
    let body = reqwest::Body::wrap_stream(first.bytes_stream().map_err(Fault::from).chain(rest));
    let joined = http::Response::builder()
        .status(200)
        .header(CONTENT_LENGTH, total)
        .body(body)
        .map_err(|e| e.to_string())?;
    Ok(reqwest::Response::from(joined))
}

async fn write_response_to_cache(
    target_dir: &Path,
    urn: &str,
    response: reqwest::Response,
    source: DownloadSource,
    secs: Option<f64>,
    app_handle: Option<&tauri::AppHandle>,
) -> Result<DownloadResult, DownloadError> {
    let final_path = target_dir.join(urn_to_filename(urn));
    let temp_path = temp_file_path(target_dir, urn);
    let file = File::create(&temp_path)
        .await
        .map_err(|err| write_failed("create", &err))?;
    let mut writer = BufWriter::with_capacity(STREAM_WRITE_BUFFER_SIZE, file);
    let content_length = response.content_length().unwrap_or(0);
    // Lets the audio engine start playing from the .part file while it's still downloading.
    let live = super::live::register(urn, temp_path.clone(), final_path.clone(), content_length);
    let mut stream = response.bytes_stream();
    let mut total_size = 0u64;
    let mut sniff = Vec::with_capacity(AUDIO_SNIFF_LEN);
    let mut last_progress = 0.0f64;

    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(chunk) => chunk,
            Err(err) => {
                cleanup_temp_file(&temp_path).await;
                return Err(DownloadError::Retryable(format!("body read: {err}")));
            }
        };

        // Before the player hears of the first bytes.
        if total_size == 0 && is_other_recording(&chunk, secs) {
            cleanup_temp_file(&temp_path).await;
            return Err(DownloadError::Fatal("a copy of another length".into()));
        }
        total_size += chunk.len() as u64;
        if sniff.len() < AUDIO_SNIFF_LEN {
            let copy_len = (AUDIO_SNIFF_LEN - sniff.len()).min(chunk.len());
            sniff.extend_from_slice(&chunk[..copy_len]);
        }

        if let Err(err) = writer.write_all(&chunk).await {
            cleanup_temp_file(&temp_path).await;
            return Err(write_failed("write", &err));
        }
        // Flush so a streaming reader can see these bytes right away.
        if let Err(err) = writer.flush().await {
            cleanup_temp_file(&temp_path).await;
            return Err(write_failed("flush", &err));
        }
        live.live.add(chunk.len() as u64);

        if let Some(app) = app_handle {
            if content_length > 0 {
                let progress = (total_size as f64 / content_length as f64).min(1.0);
                if progress - last_progress >= PROGRESS_EMIT_STEP || progress >= 1.0 {
                    last_progress = progress;
                    let _ = app.emit(
                        "track:download-progress",
                        serde_json::json!({
                            "urn": urn,
                            "downloaded": total_size,
                            "total": content_length,
                            "progress": progress,
                            "source": source.label(),
                        }),
                    );
                }
            }
        }
    }

    if let Err(err) = writer.flush().await {
        cleanup_temp_file(&temp_path).await;
        return Err(write_failed("flush", &err));
    }
    drop(writer);

    if content_length > 0 && total_size < content_length {
        cleanup_temp_file(&temp_path).await;
        return Err(DownloadError::Retryable(format!(
            "truncated response: got {total_size} of {content_length} bytes"
        )));
    }

    if !is_valid_audio(&sniff, total_size) {
        cleanup_temp_file(&temp_path).await;
        return Err(DownloadError::Fatal("Invalid audio data".into()));
    }
    // All bytes are on disk: streaming readers may now hit EOF normally.
    live.complete();

    finalize_temp(temp_path, final_path, source).await
}

/// Moves a fully written `.tmp` file into place next to its metadata, keeping an already valid
/// cached copy if one appeared meanwhile.
async fn finalize_temp(
    temp_path: PathBuf,
    final_path: PathBuf,
    source: DownloadSource,
) -> Result<DownloadResult, DownloadError> {
    let cache_meta = TrackCacheMetadata {
        source: Some(source),
    };

    if is_valid_cached_file(&final_path) {
        cleanup_temp_file(&temp_path).await;
        return Ok(DownloadResult { path: final_path });
    }

    write_cache_metadata(&final_path, &cache_meta).await;
    match tokio::fs::rename(&temp_path, &final_path).await {
        Ok(()) => Ok(DownloadResult { path: final_path }),
        Err(first_err) => {
            if is_valid_cached_file(&final_path) {
                cleanup_temp_file(&temp_path).await;
                return Ok(DownloadResult { path: final_path });
            }

            tokio::fs::remove_file(&final_path).await.ok();
            match tokio::fs::rename(&temp_path, &final_path).await {
                Ok(()) => Ok(DownloadResult { path: final_path }),
                Err(second_err) => {
                    cleanup_temp_file(&temp_path).await;
                    remove_cache_metadata(&final_path);
                    Err(DownloadError::Fatal(format!(
                        "Cache rename failed: {first_err}; {second_err}"
                    )))
                }
            }
        }
    }
}

/// Write a fully buffered audio payload (e.g. anon HLS download) to cache.
async fn write_bytes_to_cache(
    target_dir: &Path,
    urn: &str,
    data: &[u8],
    source: DownloadSource,
    app_handle: Option<&tauri::AppHandle>,
) -> Result<DownloadResult, DownloadError> {
    let total_size = data.len() as u64;
    let sniff_len = AUDIO_SNIFF_LEN.min(data.len());
    if !is_valid_audio(&data[..sniff_len], total_size) {
        return Err(DownloadError::Fatal("Invalid audio data".into()));
    }

    if let Some(app) = app_handle {
        let _ = app.emit(
            "track:download-progress",
            serde_json::json!({
                "urn": urn,
                "downloaded": total_size,
                "total": total_size,
                "progress": 0.96,
                "source": source.label(),
            }),
        );
    }

    let final_path = target_dir.join(urn_to_filename(urn));
    let temp_path = temp_file_path(target_dir, urn);

    let file = File::create(&temp_path)
        .await
        .map_err(|err| write_failed("create", &err))?;
    let mut writer = BufWriter::with_capacity(STREAM_WRITE_BUFFER_SIZE, file);
    if let Err(err) = writer.write_all(data).await {
        cleanup_temp_file(&temp_path).await;
        return Err(write_failed("write", &err));
    }
    if let Err(err) = writer.flush().await {
        cleanup_temp_file(&temp_path).await;
        return Err(write_failed("flush", &err));
    }
    drop(writer);

    finalize_temp(temp_path, final_path, source).await
}

/// Download a track from an API URL to cache.
async fn download_api(
    client: &Client,
    target_dir: &Path,
    urn: &str,
    url: &str,
    session_id: Option<&str>,
    app_handle: Option<&tauri::AppHandle>,
) -> Result<DownloadResult, DownloadError> {
    let mut req = client.get(url);
    if let Some(sid) = session_id {
        req = req.header("x-session-id", sid);
    }

    let response = req.send().await.map_err(|err| {
        DownloadError::Retryable(format!("request: {}", format_reqwest_error(err)))
    })?;
    let status = response.status();

    if status.is_success() {
        return write_response_to_cache(
            target_dir,
            urn,
            response,
            DownloadSource::Api,
            None,
            app_handle,
        )
        .await;
    }

    let body = match response.text().await {
        Ok(body) => normalize_error_body(&body),
        Err(err) => Some(format!(
            "failed to read response body: {}",
            format_reqwest_error(err)
        )),
    };
    let message = if let Some(body) = body {
        format!("HTTP {}: {}", status, body)
    } else {
        format!("HTTP {}", status)
    };
    // 4xx (except timeout / rate limit) won't change on retry — fail fast to the next URL.
    let code = status.as_u16();
    if (400..500).contains(&code) && code != 408 && code != 429 {
        return Err(DownloadError::Fatal(message));
    }
    Err(DownloadError::Retryable(message))
}

impl TrackCacheState {
    pub fn try_acquire_preload_slot(&self) -> Option<OwnedSemaphorePermit> {
        self.preload_limiter.clone().try_acquire_owned().ok()
    }

    /// Wire up the Tauri AppHandle so that anon/cache writes can persist
    /// diagnostics to `desktop.log`.
    pub fn set_app_handle(&mut self, handle: tauri::AppHandle) {
        self.anon.set_app_handle(handle.clone());
        self.app_handle = Some(handle);
    }

    fn diag(&self, level: &str, msg: String) {
        if let Some(app) = self.app_handle.as_ref() {
            log_native(app, level, &msg);
        }
    }

    fn file_path(&self, urn: &str) -> PathBuf {
        self.audio_dir.join(urn_to_filename(urn))
    }

    fn liked_file_path(&self, urn: &str) -> PathBuf {
        self.liked_dir.join(urn_to_filename(urn))
    }

    /// Resolve the existing cached path (liked dir takes priority).
    /// Returns `None` if the track is not cached in either directory.
    /// Removes corrupted/truncated files if found.
    fn resolve_path(&self, urn: &str) -> Option<PathBuf> {
        let liked = self.liked_file_path(urn);
        if liked.exists() {
            if is_valid_cached_file(&liked) {
                return Some(liked);
            }
            remove_if_corrupt(&liked);
        }
        let audio = self.file_path(urn);
        if audio.exists() {
            if is_valid_cached_file(&audio) {
                return Some(audio);
            }
            remove_if_corrupt(&audio);
        }
        None
    }

    pub fn is_cached(&self, urn: &str) -> bool {
        self.resolve_path(urn).is_some()
    }

    pub fn get_cache_entry(&self, urn: &str) -> Option<TrackCacheEntry> {
        let path = self.resolve_path(urn)?;
        Some(TrackCacheEntry::from_path_and_meta(
            &path,
            read_cache_metadata(&path),
        ))
    }

    pub fn mark_played(&self, urn: &str) {
        if let Some(path) = self.resolve_path(urn) {
            mark_used(&path);
        }
    }

    /// Where a new download of the track goes.
    fn folder_for(&self, urn: &str, liked: bool) -> &PathBuf {
        let back = || self.back_to_liked.lock().is_ok_and(|b| b.contains(urn));
        if liked || back() {
            &self.liked_dir
        } else {
            &self.audio_dir
        }
    }

    /// Throws out a broken file; the player then downloads the track again.
    pub fn remove_cached(&self, urn: &str) -> bool {
        if self.liked_file_path(urn).exists() {
            if let Ok(mut back) = self.back_to_liked.lock() {
                back.insert(urn.to_string());
            }
        }
        let mut removed = false;
        for path in [self.file_path(urn), self.liked_file_path(urn)] {
            if path.exists() && std::fs::remove_file(&path).is_ok() {
                remove_cache_metadata(&path);
                removed = true;
            }
        }
        removed
    }

    /// Download track, save to cache. Coalesces concurrent requests for the same URN.
    /// Tries each URL in order with retries, falling back to the next on failure.
    fn storage_host_available(&self, host: &str) -> bool {
        let Ok(map) = self.storage_cooldowns.lock() else {
            return true;
        };
        match map.get(host) {
            None => true,
            Some((failures, failed_at)) => {
                *failures < STORAGE_COOLDOWN_AFTER
                    || now_secs().saturating_sub(*failed_at) >= STORAGE_COOLDOWN_SECS
            }
        }
    }

    fn mark_storage_host_failed(&self, host: &str) {
        if let Ok(mut map) = self.storage_cooldowns.lock() {
            let entry = map.entry(host.to_string()).or_insert((0, 0));
            entry.0 = entry.0.saturating_add(1);
            entry.1 = now_secs();
        }
    }

    fn mark_storage_host_ok(&self, host: &str) {
        if let Ok(mut map) = self.storage_cooldowns.lock() {
            map.remove(host);
        }
    }

    /// Swaps a file that was saved in SoundCloud's low quality for the storage's richer copy, so
    /// the next play sounds better. The low file stays until the new one is whole.
    pub async fn improve(&self, urn: &str, duration_ms: u64, storage_urls: &[String]) {
        let Some(path) = self.resolve_path(urn) else {
            return;
        };
        let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if !is_low_bitrate(size, duration_ms) || !self.note_improved(urn) {
            return;
        }
        for url in storage_urls {
            let Some(host) = host_of(url).filter(|h| self.storage_host_available(h)) else {
                continue;
            };
            let asked = self.storage_client.now().get(url).send();
            let data = match asked.await.and_then(|r| r.error_for_status()) {
                Ok(resp) => resp.bytes().await,
                Err(e) => Err(e),
            };
            match data {
                Ok(data) => {
                    let sniff = &data[..AUDIO_SNIFF_LEN.min(data.len())];
                    let richer = data.len() as u64 > size * 5 / 4;
                    let same = !is_other_recording(&data, Some(duration_ms as f64 / 1000.0));
                    if richer && same && is_valid_audio(sniff, data.len() as u64) {
                        self.replace_cached(&path, urn, &data).await;
                    }
                    return;
                }
                Err(e) if e.is_status() => {}
                Err(_) => self.mark_storage_host_failed(&host),
            }
        }
    }

    /// False when this run of the app has already tried the track.
    fn note_improved(&self, urn: &str) -> bool {
        self.improved
            .lock()
            .map(|mut tried| tried.insert(urn.to_string()))
            .unwrap_or(false)
    }

    async fn replace_cached(&self, path: &Path, urn: &str, data: &[u8]) {
        if let Err(e) = atomic_file::write(path, data).await {
            self.diag("WARN", format!("[TrackCache] {urn} kept its low copy: {e}"));
            return;
        }
        let source = Some(DownloadSource::Storage);
        write_cache_metadata(path, &TrackCacheMetadata { source }).await;
        self.diag("INFO", format!("[TrackCache] {urn} has a richer copy now"));
    }

    pub async fn ensure_cached(
        &self,
        urn: &str,
        urls: &[String],
        storage_urls: &[String],
        session_id: Option<&str>,
        best: bool,
        liked: bool,
    ) -> Result<TrackCacheEntry, String> {
        if liked {
            let _ = self.promote_to_liked(urn).await;
        }
        if let Some(path) = self.resolve_path(urn) {
            mark_used(&path);
            #[cfg(debug_assertions)]
            println!("[TrackCache] hit: {urn}");
            return Ok(TrackCacheEntry::from_path_and_meta(
                &path,
                read_cache_metadata(&path),
            ));
        }

        let target_dir = self.folder_for(urn, liked);

        let path = self
            .download_once(urn, || {
                self.download_with_fallback(target_dir, urn, urls, storage_urls, session_id, best)
            })
            .await?;
        // The download may have been begun for somebody who does not keep the song for good.
        if liked {
            let _ = self.promote_to_liked(urn).await;
        }
        let path = self.resolve_path(urn).unwrap_or(path);
        mark_used(&path);
        Ok(TrackCacheEntry::from_path_and_meta(&path, read_cache_metadata(&path)))
    }

    /// Downloads a song once, however many ask for it at the same time: the first one does it and
    /// the others wait. If the first one is called off, one of those who wait goes on in its place.
    async fn download_once<F>(
        &self,
        urn: &str,
        download: impl FnOnce() -> F,
    ) -> Result<PathBuf, String>
    where
        F: Future<Output = Result<PathBuf, String>>,
    {
        let active: ActiveDownload =
            self.active.lock().await.entry(urn.to_string()).or_default().clone();
        let result = active.get_or_init(download).await.clone();
        let mut all = self.active.lock().await;
        // Another download of the song may have begun since this one ended.
        if all.get(urn).is_some_and(|it| Arc::ptr_eq(it, &active)) {
            all.remove(urn);
        }
        result
    }

    /// For tracks SoundCloud won't serve: find the same song on Zaycev.net (fast, direct
    /// MP3), then YouTube (yt-dlp), and cache it under the same URN so likes, playlists and
    /// offline keep working. Streams like any other download via `live`.
    /// YouTube Music radio for a song (metadata only) — the "new" part of My Wave.
    pub async fn ytm_radio(
        &self,
        query: &str,
        duration_ms: Option<u64>,
        limit: usize,
    ) -> Result<Vec<super::youtube::RadioTrack>, String> {
        let bin_dir = self
            .audio_dir
            .parent()
            .map(|p| p.join("bin"))
            .unwrap_or_else(|| self.audio_dir.join("bin"));
        let bin = super::youtube::ensure_ytdlp(&bin_dir, &self.client.now()).await?;
        super::youtube::radio(&bin, query, duration_ms.map(|ms| ms as f64 / 1000.0), limit).await
    }

    /// Resolves a soundcloud.com link (used by import by link).
    pub async fn resolve_soundcloud_url(&self, url: &str) -> Result<serde_json::Value, String> {
        self.anon.resolve_url(url).await
    }

    /// A list of an open profile, read from SoundCloud itself.
    pub async fn site_list(&self, user_id: u64, list: SiteList) -> Result<Vec<SiteEntry>, String> {
        self.anon.site_list(user_id, list).await
    }

    /// The urns of the songs of an open playlist, read from SoundCloud itself.
    pub async fn site_playlist(&self, id: u64) -> Result<Vec<String>, String> {
        self.anon.site_playlist(id).await
    }

    pub async fn cache_from_fallback(
        &self,
        urn: &str,
        artist: &str,
        title: &str,
        duration_ms: Option<u64>,
        sources: &[String],
    ) -> Result<TrackCacheEntry, String> {
        if let Some(path) = self.resolve_path(urn) {
            return Ok(TrackCacheEntry::from_path_and_meta(
                &path,
                read_cache_metadata(&path),
            ));
        }
        let secs = duration_ms.map(|ms| ms as f64 / 1000.0);
        let started = std::time::Instant::now();
        // Fallback sources in the user's order; the first one that finds the song wins.
        let order: Vec<&str> = if sources.is_empty() {
            vec!["zaycev", "youtube"]
        } else {
            sources.iter().map(String::as_str).collect()
        };
        let mut errors = Vec::new();
        let mut found = None;
        for name in order {
            let res = match name {
                "zaycev" => super::zaycev::find_audio_url(&self.client.now(), artist, title, secs)
                    .await
                    .map(|u| (u, DownloadSource::Zaycev, "zaycev")),
                "youtube" => {
                    let bin_dir = self
                        .audio_dir
                        .parent()
                        .map(|p| p.join("bin"))
                        .unwrap_or_else(|| self.audio_dir.join("bin"));
                    match super::youtube::ensure_ytdlp(&bin_dir, &self.client.now()).await {
                        Ok(bin) => {
                            let query = format!("{artist} {title}");
                            super::youtube::find_audio_url(&bin, query.trim(), secs)
                                .await
                                .map(|u| (u, DownloadSource::Youtube, "youtube"))
                        }
                        Err(e) => Err(e),
                    }
                }
                _ => continue,
            };
            match res {
                Ok(hit) => {
                    found = Some(hit);
                    break;
                }
                Err(e) => errors.push(e),
            }
        }
        let (url, source, label) = found.ok_or_else(|| {
            if errors.is_empty() {
                "no fallback sources enabled".to_string()
            } else {
                errors.join("; ")
            }
        })?;
        let resp = if matches!(source, DownloadSource::Youtube) {
            fetch_in_ranges(&self.client.now(), &url).await
        } else {
            self.client
                .now()
                .get(&url)
                .send()
                .await
                .and_then(|r| r.error_for_status())
                .map_err(|e| e.to_string())
        }
        .map_err(|e| format!("{label} audio: {e}"))?;
        println!(
            "[TrackCache] {urn} → {label} fallback (resolved in {}ms)",
            started.elapsed().as_millis()
        );
        let result = write_response_to_cache(
            self.folder_for(urn, false),
            urn,
            resp,
            source,
            None,
            self.app_handle.as_ref(),
        )
        .await
        .map_err(|e| match e {
            DownloadError::Fatal(e) | DownloadError::Retryable(e) => e,
        })?;
        Ok(TrackCacheEntry::from_path_and_meta(
            &result.path,
            read_cache_metadata(&result.path),
        ))
    }

    /// A track straight from SoundCloud's public API: it saves a hop through our servers when the
    /// listener can reach SoundCloud. Bytes are mirrored into a live .part file, so playback can
    /// start on the first segments (see `live`); the finished track still goes to the cache.
    async fn ask_soundcloud(&self, target_dir: &Path, urn: &str, taste: Taste) -> Direct {
        let start = std::time::Instant::now();
        if let Some(app) = self.app_handle.as_ref() {
            let _ = app.emit(
                "track:download-progress",
                serde_json::json!({ "urn": urn, "downloaded": 0, "total": 1, "progress": 0.05, "source": "anon" }),
            );
        }
        let live_path = temp_file_path(target_dir, urn);
        let live_guard = super::live::register(
            urn,
            live_path.clone(),
            target_dir.join(urn_to_filename(urn)),
            0,
        );
        let anon_sink = AnonSink {
            urn,
            app: self.app_handle.as_ref(),
            last_pct: std::sync::atomic::AtomicU64::new(5),
            file: StdMutex::new(std::fs::File::create(&live_path).ok()),
            live: live_guard.live.clone(),
        };
        let found = self.anon.get_stream(urn, taste, &anon_sink).await;
        if matches!(found, Ok(AnonStream::Audio(_))) {
            live_guard.complete();
        } else {
            drop(live_guard);
        }
        drop(anon_sink);
        // A streaming reader may still hold it open; Windows deletes it once released.
        std::fs::remove_file(&live_path).ok();

        let say = |level: &str, line: String| {
            println!("{line}");
            self.diag(level, line);
        };
        match found {
            Ok(AnonStream::Audio(data)) => {
                let written = write_bytes_to_cache(
                    target_dir,
                    urn,
                    &data,
                    DownloadSource::Anon,
                    self.app_handle.as_ref(),
                )
                .await;
                match written {
                    Ok(res) => {
                        let (kb, ms) = (data.len() / 1024, start.elapsed().as_millis());
                        say(
                            "INFO",
                            format!("[TrackCache] downloaded {urn} via anon — {kb} KB in {ms}ms"),
                        );
                        Direct::Saved(res.path)
                    }
                    Err(DownloadError::Fatal(e) | DownloadError::Retryable(e)) => {
                        let line = format!("[TrackCache] anon write failed for {urn}: {e}");
                        say("ERROR", line);
                        Direct::Failed(None)
                    }
                }
            }
            Ok(AnonStream::OnlyLow(secs)) => {
                say(
                    "INFO",
                    format!("[TrackCache] anon: only a low copy of {urn}"),
                );
                Direct::OnlyLow(secs)
            }
            Ok(AnonStream::Nothing) => {
                say(
                    "INFO",
                    format!("[TrackCache] anon: no usable transcoding for {urn}"),
                );
                Direct::Failed(None)
            }
            Err(e) => {
                say("WARN", format!("[TrackCache] anon failed for {urn}: {e}"));
                Direct::Failed(Some(format!("anon: {e}")))
            }
        }
    }

    /// The storage server's own stream, the first host that has the track. `secs`: length of the
    /// song, where it is known.
    async fn ask_storage(
        &self,
        target_dir: &Path,
        urn: &str,
        storage_urls: &[&String],
        secs: Option<f64>,
        wait_ms: u64,
    ) -> Option<PathBuf> {
        let start = std::time::Instant::now();
        for storage_url in storage_urls {
            let Some(host) = host_of(storage_url) else {
                continue;
            };
            if !self.storage_host_available(&host) {
                continue;
            }

            let headers_res = tokio::time::timeout(
                Duration::from_millis(wait_ms),
                self.storage_client.now().get(*storage_url).send(),
            )
            .await;

            match headers_res {
                Ok(Ok(resp)) if resp.status().is_success() => {
                    self.mark_storage_host_ok(&host);
                    println!("[TrackCache] {urn} → storage stream ({host})");
                    match write_response_to_cache(
                        target_dir,
                        urn,
                        resp,
                        DownloadSource::Storage,
                        secs,
                        self.app_handle.as_ref(),
                    )
                    .await
                    {
                        Ok(result) => {
                            let kb = std::fs::metadata(&result.path)
                                .map(|m| m.len() / 1024)
                                .unwrap_or(0);
                            let ms = start.elapsed().as_millis();
                            println!(
                                "[TrackCache] downloaded {urn} via storage stream — {kb} KB in {ms}ms"
                            );
                            return Some(result.path);
                        }
                        Err(DownloadError::Fatal(e)) => {
                            let line = format!("[TrackCache] storage write failed for {urn}: {e}");
                            self.diag("WARN", line);
                        }
                        Err(DownloadError::Retryable(e)) => {
                            eprintln!("[TrackCache] storage download failed for {urn}: {e}");
                        }
                    }
                }
                Ok(Ok(resp)) if resp.status().as_u16() == 404 || resp.status().as_u16() == 410 => {
                    self.mark_storage_host_ok(&host);
                }
                Ok(Ok(resp)) => {
                    eprintln!(
                        "[TrackCache] storage HTTP {} for {urn} ({host})",
                        resp.status()
                    );
                    self.mark_storage_host_failed(&host);
                }
                Ok(Err(err)) => {
                    eprintln!("[TrackCache] storage failed for {urn} ({host}): {err}");
                    self.mark_storage_host_failed(&host);
                }
                Err(_) => {
                    eprintln!("[TrackCache] storage headers timeout for {urn} ({host})");
                    self.mark_storage_host_failed(&host);
                }
            }
        }

        None
    }

    /// SoundCloud itself, then the storage, then the API with retries.
    async fn download_with_fallback(
        &self,
        target_dir: &Path,
        urn: &str,
        urls: &[String],
        storage_urls: &[String],
        session_id: Option<&str>,
        best: bool,
    ) -> Result<PathBuf, String> {
        let start = std::time::Instant::now();
        let mut last_err = String::from("no stream URLs provided");

        // Sort storage URLs: healthy hosts first.
        let mut sorted: Vec<&String> = storage_urls.iter().collect();
        sorted.sort_by_key(|url| {
            let healthy = host_of(url)
                .map(|h| self.storage_host_available(&h))
                .unwrap_or(true);
            if healthy {
                0
            } else {
                1
            }
        });

        // 1. SoundCloud. Of one track in eight it gives out 96 kbit/s only; our storage has nearly
        //    all of those twice as rich, so it is asked before the low copy is taken.
        let taste = if best { Taste::Good } else { Taste::Light };
        let mut direct = self.ask_soundcloud(target_dir, urn, taste).await;
        let mut secs = None;
        if let Direct::OnlyLow(known) = direct {
            secs = known;
            let wait_ms = RICHER_HEADERS_TIMEOUT_MS;
            let richer = self.ask_storage(target_dir, urn, &sorted, secs, wait_ms);
            if let Some(path) = richer.await {
                return Ok(path);
            }
            direct = self.ask_soundcloud(target_dir, urn, Taste::Any).await;
        }
        match direct {
            Direct::Saved(path) => return Ok(path),
            Direct::Failed(Some(e)) => last_err = e,
            Direct::Failed(None) | Direct::OnlyLow(_) => {}
        }
        // Without API URLs only SoundCloud was meant.
        if urls.is_empty() {
            return Err(last_err);
        }

        // 2. Try storage `/redirect/...` URLs — fast presign + direct S3 download.
        //    Saves storage server bandwidth when S3 is reachable from the user.
        //    No cooldown is recorded here: a failure may be S3-side (banned/blocked),
        //    but the storage stream fallback (step 3) might still work.
        // A host whose redirect timed out is unreachable for this track's other URLs too.
        let mut redirect_timed_out: Vec<String> = Vec::new();
        for storage_url in &sorted {
            let Some(host) = host_of(storage_url) else {
                continue;
            };
            if redirect_timed_out.contains(&host) {
                continue;
            }
            let Some(redirect_url) = make_redirect_url(storage_url) else {
                continue;
            };

            let headers_res = tokio::time::timeout(
                Duration::from_millis(STORAGE_HEADERS_TIMEOUT_MS),
                self.client.now().get(&redirect_url).send(),
            )
            .await;

            match headers_res {
                Ok(Ok(resp)) if resp.status().is_success() => {
                    println!("[TrackCache] {urn} → s3 (redirect via {host})");
                    match write_response_to_cache(
                        target_dir,
                        urn,
                        resp,
                        DownloadSource::Storage,
                        secs,
                        self.app_handle.as_ref(),
                    )
                    .await
                    {
                        Ok(result) => {
                            let kb = std::fs::metadata(&result.path)
                                .map(|m| m.len() / 1024)
                                .unwrap_or(0);
                            let ms = start.elapsed().as_millis();
                            println!("[TrackCache] downloaded {urn} via s3 — {kb} KB in {ms}ms");
                            return Ok(result.path);
                        }
                        Err(DownloadError::Fatal(e)) => {
                            eprintln!("[TrackCache] s3 write failed for {urn}: {e}");
                        }
                        Err(DownloadError::Retryable(e)) => {
                            eprintln!("[TrackCache] s3 download failed for {urn}: {e}");
                        }
                    }
                }
                Ok(Ok(resp)) if resp.status().as_u16() == 404 || resp.status().as_u16() == 410 => {}
                Ok(Ok(resp)) => {
                    eprintln!(
                        "[TrackCache] s3 redirect HTTP {} for {urn} ({host})",
                        resp.status()
                    );
                }
                Ok(Err(err)) => {
                    eprintln!("[TrackCache] s3 redirect failed for {urn} ({host}): {err}");
                }
                Err(_) => {
                    eprintln!("[TrackCache] s3 redirect headers timeout for {urn} ({host})");
                    redirect_timed_out.push(host);
                }
            }
        }

        // 3. Storage stream fallback — proxies S3 bytes through the storage server.
        //    Used when the user cannot reach S3 directly (e.g. region-blocked).
        let stored = self.ask_storage(target_dir, urn, &sorted, secs, STORAGE_HEADERS_TIMEOUT_MS);
        if let Some(path) = stored.await {
            return Ok(path);
        }

        // 4. Try each API URL in order
        for (i, url) in urls.iter().enumerate() {
            println!("[TrackCache] trying URL #{} for {urn} - {url}", i + 1);

            match self
                .download_api_with_retries(target_dir, urn, url, session_id)
                .await
            {
                Ok(path) => {
                    let kb = std::fs::metadata(&path)
                        .map(|meta| meta.len() / 1024)
                        .unwrap_or(0);
                    let ms = start.elapsed().as_millis();
                    println!("[TrackCache] downloaded {urn} via api — {kb} KB in {ms}ms");
                    return Ok(path);
                }
                Err(err) => {
                    // "no stream available" is about the track, not the quality: the sq URL
                    // would answer the same 404, so don't spend a round trip on it.
                    let no_stream = err.starts_with("HTTP 404") && err.contains("no stream");
                    if i + 1 < urls.len() && !no_stream {
                        eprintln!(
                            "[TrackCache] {urn} URL #{} failed, trying next: {err}",
                            i + 1
                        );
                    }
                    last_err = err;
                    if no_stream {
                        break;
                    }
                }
            }
        }

        eprintln!("[TrackCache] gave up on {urn}: {last_err}");
        Err(last_err)
    }

    /// Download from a single URL with retries for retryable errors.
    async fn download_api_with_retries(
        &self,
        target_dir: &Path,
        urn: &str,
        url: &str,
        session_id: Option<&str>,
    ) -> Result<PathBuf, String> {
        let mut last_err = String::new();

        for attempt in 0..=RETRY_DELAYS_MS.len() {
            if attempt > 0 {
                eprintln!("[TrackCache] retry #{attempt} for {urn}: {last_err}");
                tokio::time::sleep(Duration::from_millis(RETRY_DELAYS_MS[attempt - 1])).await;
            }

            match download_api(
                &self.client.now(),
                target_dir,
                urn,
                url,
                session_id,
                self.app_handle.as_ref(),
            )
            .await
            {
                Ok(result) => return Ok(result.path),
                Err(DownloadError::Fatal(err)) => return Err(err),
                Err(DownloadError::Retryable(err)) => {
                    last_err = err;
                }
            }
        }

        Err(last_err)
    }

    pub fn cache_size(&self) -> u64 {
        dir_size(&self.audio_dir)
    }

    pub fn liked_cache_size(&self) -> u64 {
        dir_size(&self.liked_dir)
    }

    pub fn cache_likes_running(&self) -> bool {
        self.likes_running.load(Ordering::Relaxed)
    }

    fn liked_has_file(&self, urn: &str) -> bool {
        let path = self.liked_file_path(urn);
        path.is_file() && !remove_if_corrupt(&path)
    }

    /// If the track lives only in the regular audio cache, move it to the
    /// protected `liked_dir`. Tries an atomic rename first and falls back to
    /// copy+remove when the dirs are on different filesystems.
    /// Returns `true` when the track ends up in `liked_dir`.
    async fn promote_to_liked(&self, urn: &str) -> bool {
        if self.liked_has_file(urn) {
            return true;
        }
        let audio = self.file_path(urn);
        if !is_valid_cached_file(&audio) {
            remove_if_corrupt(&audio);
            return false;
        }

        let liked = self.liked_file_path(urn);
        let audio_meta = cache_metadata_path(&audio);
        let liked_meta = cache_metadata_path(&liked);

        if tokio::fs::rename(&audio, &liked).await.is_ok() {
            tokio::fs::rename(&audio_meta, &liked_meta).await.ok();
            mark_used(&liked);
            return true;
        }

        let bytes = match tokio::fs::read(&audio).await {
            Ok(bytes) => bytes,
            Err(_) => return false,
        };
        if atomic_file::write(&liked, &bytes).await.is_err() {
            return false;
        }
        if let Ok(meta_bytes) = tokio::fs::read(&audio_meta).await {
            atomic_file::write(&liked_meta, &meta_bytes).await.ok();
            tokio::fs::remove_file(&audio_meta).await.ok();
        }
        tokio::fs::remove_file(&audio).await.ok();
        mark_used(&liked);
        true
    }

    pub fn cancel_cache_likes(&self) {
        self.likes_cancel.store(true, Ordering::Relaxed);
    }

    /// Cancelled, or no song fits on the disk any more: each next one would be downloaded in vain.
    fn likes_must_stop(&self) -> bool {
        self.likes_cancel.load(Ordering::Relaxed) || DISK_FULL.load(Ordering::Relaxed)
    }

    /// Bulk cache liked tracks to the protected `liked_dir`, respecting a
    /// per-instance concurrency limit. Emits progress events and short-circuits
    /// when `cancel_cache_likes` is called or the disk is full. The op is
    /// idempotent — already cached URNs are skipped without emitting a slot.
    pub async fn cache_likes(&self, entries: Vec<LikeCacheEntry>) -> Result<(), String> {
        if self.likes_running.swap(true, Ordering::Relaxed) {
            return Err("cache_likes already running".into());
        }
        self.likes_cancel.store(false, Ordering::Relaxed);
        DISK_FULL.store(false, Ordering::Relaxed);

        let total = entries.len() as u32;
        let done = Arc::new(std::sync::atomic::AtomicU32::new(0));
        let failed = Arc::new(std::sync::atomic::AtomicU32::new(0));
        let skipped = Arc::new(std::sync::atomic::AtomicU32::new(0));
        let start = std::time::Instant::now();

        self.emit_likes_progress(
            "start",
            total,
            done.load(Ordering::Relaxed),
            failed.load(Ordering::Relaxed),
            skipped.load(Ordering::Relaxed),
            None,
        );

        let mut handles = Vec::with_capacity(entries.len());

        for entry in entries {
            if self.likes_must_stop() {
                break;
            }

            if self.liked_has_file(&entry.urn) {
                skipped.fetch_add(1, Ordering::Relaxed);
                done.fetch_add(1, Ordering::Relaxed);
                self.emit_likes_progress(
                    "progress",
                    total,
                    done.load(Ordering::Relaxed),
                    failed.load(Ordering::Relaxed),
                    skipped.load(Ordering::Relaxed),
                    Some(&entry.urn),
                );
                continue;
            }

            if self.promote_to_liked(&entry.urn).await {
                skipped.fetch_add(1, Ordering::Relaxed);
                done.fetch_add(1, Ordering::Relaxed);
                self.emit_likes_progress(
                    "progress",
                    total,
                    done.load(Ordering::Relaxed),
                    failed.load(Ordering::Relaxed),
                    skipped.load(Ordering::Relaxed),
                    Some(&entry.urn),
                );
                continue;
            }

            let Ok(permit) = self.likes_limiter.clone().acquire_owned().await else {
                break;
            };
            if self.likes_must_stop() {
                break;
            }

            let state = self.clone();
            let done = done.clone();
            let failed = failed.clone();
            let skipped = skipped.clone();

            let handle = tokio::spawn(async move {
                let _permit = permit;
                if state.likes_must_stop() {
                    return;
                }
                let LikeCacheEntry {
                    urn,
                    urls,
                    storage_urls,
                    session_id,
                    best,
                } = entry;
                let result = state
                    .ensure_cached(&urn, &urls, &storage_urls, session_id.as_deref(), best, true)
                    .await;
                if result.is_err() {
                    failed.fetch_add(1, Ordering::Relaxed);
                } else {
                    skipped.fetch_add(0, Ordering::Relaxed);
                }
                done.fetch_add(1, Ordering::Relaxed);
                state.emit_likes_progress(
                    "progress",
                    total,
                    done.load(Ordering::Relaxed),
                    failed.load(Ordering::Relaxed),
                    skipped.load(Ordering::Relaxed),
                    Some(&urn),
                );
            });

            handles.push(handle);
        }

        for handle in handles {
            let _ = handle.await;
        }

        let cancelled = self.likes_cancel.load(Ordering::Relaxed);
        self.likes_running.store(false, Ordering::Relaxed);
        self.likes_cancel.store(false, Ordering::Relaxed);

        let final_done = done.load(Ordering::Relaxed);
        let final_failed = failed.load(Ordering::Relaxed);
        let final_skipped = skipped.load(Ordering::Relaxed);
        // Another download may have met the full disk after this run had saved everything.
        let full = DISK_FULL.load(Ordering::Relaxed) && (final_done < total || final_failed > 0);
        let phase = if cancelled {
            "cancelled"
        } else if full {
            "full"
        } else {
            "done"
        };

        self.emit_likes_progress(
            phase,
            total,
            final_done,
            final_failed,
            final_skipped,
            None,
        );

        println!(
            "[TrackCache] cache_likes {} — done={}/{} failed={} skipped={} in {}ms",
            phase,
            final_done,
            total,
            final_failed,
            final_skipped,
            start.elapsed().as_millis()
        );

        Ok(())
    }

    fn emit_likes_progress(
        &self,
        phase: &str,
        total: u32,
        done: u32,
        failed: u32,
        skipped: u32,
        urn: Option<&str>,
    ) {
        let Some(app) = self.app_handle.as_ref() else {
            return;
        };
        let _ = app.emit(
            "track:cache-likes-progress",
            serde_json::json!({
                "phase": phase,
                "total": total,
                "done": done,
                "failed": failed,
                "skipped": skipped,
                "urn": urn,
            }),
        );
    }

    pub fn clear_cache(&self) {
        clear_audio_dir(&self.audio_dir);
    }

    pub fn clear_liked_cache(&self) {
        clear_audio_dir(&self.liked_dir);
        if let Ok(mut back) = self.back_to_liked.lock() {
            back.clear();
        }
    }

    pub fn list_cached_urns(&self) -> Vec<String> {
        let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut urns: Vec<String> = Vec::new();
        for dir in [&self.liked_dir, &self.audio_dir] {
            collect_cached_urns(dir, &mut seen, &mut urns);
        }
        urns
    }

    pub fn enforce_limit(&self, limit_mb: u64, protected_urns: &[String]) {
        if limit_mb == 0 {
            return;
        }
        let limit_bytes = limit_mb * 1024 * 1024;
        let protected: std::collections::HashSet<String> =
            protected_urns.iter().map(|u| urn_to_filename(u)).collect();
        let now = SystemTime::now();

        let mut files: Vec<(PathBuf, u64, std::time::SystemTime)> = Vec::new();
        let mut total = 0u64;

        if let Ok(entries) = std::fs::read_dir(&self.audio_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let Ok(meta) = entry.metadata() else {
                    continue;
                };
                if !meta.is_file() {
                    continue;
                }

                // Clean up abandoned temp files older than 30 minutes
                if is_temp_cache_file(&path) {
                    if let Ok(mod_time) = meta.modified() {
                        if now.duration_since(mod_time).unwrap_or_default()
                            > Duration::from_secs(1800)
                        {
                            std::fs::remove_file(&path).ok();
                        }
                    }
                    continue;
                }

                // Clean up orphan .meta.json files whose audio file no longer exists
                if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                    if let Some(base_name) = name.strip_suffix(CACHE_METADATA_EXT) {
                        if !self.audio_dir.join(base_name).exists() {
                            std::fs::remove_file(&path).ok();
                        }
                        continue;
                    }
                }

                if !is_audio_cache_file(&path) {
                    continue;
                }

                let size = meta.len();
                total += size;
                let file_name = entry.file_name().to_string_lossy().into_owned();
                if protected.contains(&file_name) {
                    continue;
                }
                let used = last_used(&meta);
                files.push((path, size, used));
            }
        }

        if total <= limit_bytes {
            return;
        }

        let before = total;
        files.sort_by_key(|(_, _, used)| *used);

        let mut removed = 0u32;
        for (path, size, _) in files {
            if total <= limit_bytes {
                break;
            }
            if std::fs::remove_file(&path).is_ok() {
                remove_cache_metadata(&path);
                total -= size;
                removed += 1;
            }
        }
        if removed > 0 {
            println!(
                "[TrackCache] evicted {removed} files, freed {} MB",
                (before - total) / (1024 * 1024)
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIR_SEQ: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard(PathBuf);

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let seq = TEST_DIR_SEQ.fetch_add(1, Ordering::Relaxed);
            let dir = std::env::temp_dir().join(format!(
                "sc_mod_test_{}_{}_{}",
                label,
                std::process::id(),
                seq
            ));
            std::fs::create_dir_all(&dir).expect("create temp test dir");
            Self(dir)
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.0).ok();
        }
    }

    #[test]
    fn validates_known_audio_magic_bytes() {
        let mut id3 = vec![0u8; 16];
        id3[..3].copy_from_slice(b"ID3");
        assert!(is_valid_audio(&id3, MIN_AUDIO_SIZE));
        assert!(!is_valid_audio(&id3, MIN_AUDIO_SIZE - 1));

        let mut ogg = vec![0u8; 16];
        ogg[..4].copy_from_slice(b"OggS");
        assert!(is_valid_audio(&ogg, 64_000));

        let mut ftyp = vec![0u8; 16];
        ftyp[4..8].copy_from_slice(b"ftyp");
        assert!(is_valid_audio(&ftyp, 64_000));

        let mut adts = vec![0u8; 16];
        adts[0] = 0xff;
        adts[1] = 0xf1;
        assert!(is_valid_audio(&adts, 64_000));

        let html_err = b"<!DOCTYPE html><";
        assert!(!is_valid_audio(html_err, 64_000));
    }

    /// Gives a file in parts, or the whole of it whenever a later part is asked for.
    async fn serve_file(file: Arc<Vec<u8>>, whole_again: bool) -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let door = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/song", door.local_addr().unwrap());
        tokio::spawn(async move {
            while let Ok((mut to, _)) = door.accept().await {
                let mut asked = vec![0; 2048];
                let n = to.read(&mut asked).await.unwrap();
                let asked = String::from_utf8_lossy(&asked[..n]).to_lowercase();
                let range = asked.split("bytes=").nth(1).and_then(|r| r.lines().next()).unwrap();
                let (from, to_byte) = range.trim().split_once('-').unwrap();
                let from: usize = from.parse().unwrap();
                let end = to_byte.parse::<usize>().unwrap().min(file.len() - 1);
                let (head, body) = if whole_again && from > 0 {
                    ("200 OK\r\n".to_string(), &file[..])
                } else {
                    let range = format!("content-range: bytes {from}-{end}/{}\r\n", file.len());
                    (format!("206 Partial Content\r\n{range}"), &file[from..=end])
                };
                let length = body.len();
                let head = format!("HTTP/1.1 {head}content-length: {length}\r\nconnection: close\r\n\r\n");
                // The other side may hang up as soon as it sees the wrong answer.
                let _ = to.write_all(head.as_bytes()).await;
                let _ = to.write_all(body).await;
            }
        });
        url
    }

    #[tokio::test]
    async fn a_whole_file_in_place_of_a_part_spoils_nothing() {
        let file: Vec<u8> = (0..RANGE_CHUNK as usize * 2 + 5).map(|i| (i % 251) as u8).collect();
        let file = Arc::new(file);
        let client = Client::builder().no_proxy().build().unwrap();
        let url = serve_file(file.clone(), false).await;
        let joined = fetch_in_ranges(&client, &url).await.unwrap().bytes().await.unwrap();
        assert!(joined == file[..], "the parts make up the file");
        let url = serve_file(file, true).await;
        assert!(fetch_in_ranges(&client, &url).await.unwrap().bytes().await.is_err());
    }

    #[test]
    fn the_codec_is_read_from_the_first_bytes() {
        assert_eq!(codec_of(b"\0\0\0\x18ftypmp42\0\0\0\0"), Some("AAC"));
        assert_eq!(codec_of(&[0xff, 0xf1, 0x50, 0x80]), Some("AAC"));
        assert_eq!(codec_of(&[0xff, 0xfb, 0x90, 0x00]), Some("MP3"));
        assert_eq!(codec_of(b"ID3\x04"), Some("MP3"));
        assert_eq!(codec_of(b"OggS\0\x02"), Some("Opus"));
        assert_eq!(codec_of(b"<html>"), None);
    }

    #[test]
    fn an_older_upload_is_known_by_its_length() {
        let file = |scale: u32, length: u32| {
            let head = b"\0\0\0\x1cftypM4A \0\0\x02\0M4A isomiso2\0\0\x54\x6cmoov\0\0\0\x6cmvhd".as_slice();
            [head, &[0; 12], &scale.to_be_bytes(), &length.to_be_bytes()].concat()
        };
        let cut = file(44_100, 5_307_390);
        assert_eq!(told_secs(&cut).map(f64::round), Some(120.0));
        assert!(is_other_recording(&cut, Some(173.4)));
        assert!(!is_other_recording(&cut, Some(120.4)));
        assert!(!is_other_recording(&cut, None));
        // A file in pieces does not know its length, a short beginning does not tell it.
        assert_eq!(told_secs(&file(1000, 0)), None);
        assert_eq!(told_secs(&cut[..50]), None);
    }

    #[test]
    fn a_low_copy_is_known_by_its_size() {
        assert!(is_low_bitrate(96_000 / 8 * 200, 200_000));
        assert!(!is_low_bitrate(160_000 / 8 * 200, 200_000));
        assert!(!is_low_bitrate(1_000, 0));
    }

    #[tokio::test]
    async fn a_richer_copy_takes_the_place_of_the_low_one() {
        let dir = TempDirGuard::new("improve");
        let state = init(dir.0.clone(), dir.0.join("liked"));
        let urn = "soundcloud:tracks:7";
        let path = state.file_path(urn);
        let song = |len: usize| [b"\0\0\0\x18ftypmp42\0\0\0\0".as_slice(), &vec![1; len]].concat();
        std::fs::write(&path, song(20_000)).unwrap();
        state.replace_cached(&path, urn, &song(50_000)).await;
        let entry = state.get_cache_entry(urn).unwrap();
        assert_eq!((entry.bytes, entry.source), (50_016, Some("storage")));
        let left = std::fs::read_dir(&dir.0).unwrap().count();
        assert_eq!(left, 2, "only the song and its metadata stay");
    }

    #[test]
    fn a_new_copy_of_a_broken_file_goes_to_the_same_folder() {
        let dir = TempDirGuard::new("broken");
        let state = init(dir.0.join("audio"), dir.0.join("liked"));
        std::fs::create_dir_all(&state.audio_dir).unwrap();
        std::fs::create_dir_all(&state.liked_dir).unwrap();
        let (kept, cached) = ("soundcloud:tracks:8", "soundcloud:tracks:9");
        std::fs::write(state.liked_file_path(kept), b"broken").unwrap();
        std::fs::write(state.file_path(cached), b"broken").unwrap();
        assert!(state.remove_cached(kept) && state.remove_cached(cached));
        assert_eq!(state.folder_for(kept, false), &state.liked_dir);
        assert_eq!(state.folder_for(cached, false), &state.audio_dir);
        state.clear_liked_cache();
        assert_eq!(state.folder_for(kept, false), &state.audio_dir);
    }

    #[test]
    fn a_full_disk_is_told_from_other_failures() {
        use std::io::{Error, ErrorKind};
        let text = |err: Error| match write_failed("write", &err) {
            DownloadError::Fatal(text) | DownloadError::Retryable(text) => text,
        };
        let code = if cfg!(windows) { 112 } else { 28 };
        assert!(text(Error::from_raw_os_error(code)).contains(DISK_FULL_TEXT));
        // This is all that is left of the error when the write went on in the background.
        assert!(text(Error::from(ErrorKind::StorageFull)).contains(DISK_FULL_TEXT));
        assert!(!text(Error::from(ErrorKind::PermissionDenied)).contains(DISK_FULL_TEXT));
    }

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn a_song_that_does_not_fit_says_so() {
        // This device takes no byte: "no space left".
        let file = OpenOptions::new().write(true).open("/dev/full").unwrap();
        let mut writer = BufWriter::new(File::from_std(file));
        let err = match writer.write_all(&[1; 20_000]).await {
            Err(err) => err,
            Ok(()) => writer.flush().await.unwrap_err(),
        };
        assert!(is_disk_full(&err), "{err:?}");
    }

    #[test]
    fn urn_filename_roundtrip() {
        let urn = "soundcloud:tracks:123456789";
        let filename = urn_to_filename(urn);
        assert_eq!(filename, "soundcloud_tracks_123456789.audio");
        assert_eq!(filename_to_urn(&filename).as_deref(), Some(urn));
    }

    #[test]
    fn enforce_limit_preserves_protected_urns_and_cleans_orphans() {
        let root = TempDirGuard::new("lru");
        let audio_dir = root.0.join("audio");
        let liked_dir = root.0.join("liked");
        std::fs::create_dir_all(&audio_dir).unwrap();
        std::fs::create_dir_all(&liked_dir).unwrap();

        let state = init(audio_dir.clone(), liked_dir);

        // Two 1 MiB files -> exceeds 1 MiB limit; protected file must survive
        let protected_urn = "soundcloud:tracks:1001";
        let evict_urn = "soundcloud:tracks:1002";

        let protected_path = audio_dir.join(urn_to_filename(protected_urn));
        let evict_path = audio_dir.join(urn_to_filename(evict_urn));

        let mut payload = vec![0u8; 900 * 1024];
        payload[..4].copy_from_slice(b"OggS");

        std::fs::write(&evict_path, &payload).unwrap();
        std::fs::write(cache_metadata_path(&evict_path), b"{}").unwrap();

        std::fs::write(&protected_path, &payload).unwrap();
        std::fs::write(cache_metadata_path(&protected_path), b"{}").unwrap();

        // Orphan metadata file should be pruned automatically
        let orphan_meta = audio_dir.join("soundcloud_tracks_9999.audio.meta.json");
        std::fs::write(&orphan_meta, b"{}").unwrap();

        state.enforce_limit(1, &[protected_urn.to_string()]);

        assert!(
            protected_path.exists(),
            "protected track must remain cached"
        );
        assert!(!evict_path.exists(), "unprotected track must be evicted");
        assert!(
            !cache_metadata_path(&evict_path).exists(),
            "evicted track metadata must be removed"
        );
        assert!(!orphan_meta.exists(), "orphan metadata must be pruned");
    }

    #[test]
    fn like_cache_entry_accepts_camel_and_snake_case() {
        let camel = r#"{"urn":"soundcloud:tracks:1","urls":["https://a"],"storageUrls":["https://b"],"sessionId":"sid"}"#;
        let parsed_camel: LikeCacheEntry = serde_json::from_str(camel).unwrap();
        assert_eq!(parsed_camel.storage_urls, vec!["https://b".to_string()]);
        assert_eq!(parsed_camel.session_id.as_deref(), Some("sid"));

        let snake = r#"{"urn":"soundcloud:tracks:2","urls":["https://a"],"storage_urls":["https://c"],"session_id":"sid2"}"#;
        let parsed_snake: LikeCacheEntry = serde_json::from_str(snake).unwrap();
        assert_eq!(parsed_snake.storage_urls, vec!["https://c".to_string()]);
        assert_eq!(parsed_snake.session_id.as_deref(), Some("sid2"));
    }

    /// Audio of `len` bytes that all are `fill`, apart from the beginning.
    fn audio(len: usize, fill: u8) -> Vec<u8> {
        [b"OggS".as_slice(), &vec![fill; len - 4]].concat()
    }

    fn folders(label: &str) -> (TempDirGuard, TrackCacheState) {
        let root = TempDirGuard::new(label);
        let (audio, liked) = (root.0.join("audio"), root.0.join("liked"));
        std::fs::create_dir_all(&audio).unwrap();
        std::fs::create_dir_all(&liked).unwrap();
        let state = init(audio, liked);
        (root, state)
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = std::fs::read_dir(dir)
            .unwrap()
            .map(|it| it.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    const SONG: &str = "soundcloud:tracks:1";
    const FILE: &str = "soundcloud_tracks_1.audio";
    const META: &str = "soundcloud_tracks_1.audio.meta.json";
    const FROM_STORAGE: TrackCacheMetadata = TrackCacheMetadata {
        source: Some(DownloadSource::Storage),
    };

    #[test]
    fn a_start_throws_out_drafts_and_nothing_else() {
        let root = TempDirGuard::new("sweep");
        let (audio_dir, liked_dir) = (root.0.join("audio"), root.0.join("liked"));
        for dir in [&audio_dir, &liked_dir] {
            std::fs::create_dir_all(dir.join("folder.tmp")).unwrap();
            for name in [FILE, META, "cover.jpg"] {
                std::fs::write(dir.join(name), audio(9_000, 1)).unwrap();
            }
            std::fs::write(dir.join(format!("{FILE}.123.part")), b"half").unwrap();
            std::fs::write(dir.join(format!("{META}.tmp")), b"{").unwrap();
        }
        init(audio_dir.clone(), liked_dir.clone());
        for dir in [&audio_dir, &liked_dir] {
            assert_eq!(names(dir), ["cover.jpg", "folder.tmp", FILE, META]);
        }
        // The folders may not be there yet.
        init(root.0.join("no"), root.0.join("nor"));
    }

    #[tokio::test]
    async fn a_liked_song_moves_to_the_protected_folder_with_what_is_known_of_it() {
        let (_root, state) = folders("promote");
        std::fs::write(state.file_path(SONG), audio(9_000, 1)).unwrap();
        write_cache_metadata(&state.file_path(SONG), &FROM_STORAGE).await;
        assert!(state.promote_to_liked(SONG).await);
        assert_eq!(names(&state.audio_dir), Vec::<String>::new());
        assert_eq!(names(&state.liked_dir), [FILE, META]);
        let entry = state.get_cache_entry(SONG).unwrap();
        assert_eq!((entry.bytes, entry.source), (9_000, Some("storage")));
        // Asked again, it is there already.
        assert!(state.promote_to_liked(SONG).await);
        assert!(!state.promote_to_liked("soundcloud:tracks:2").await);
    }

    #[tokio::test]
    async fn a_song_that_cannot_be_moved_stays_where_it_was() {
        let (_root, state) = folders("stuck");
        std::fs::write(state.file_path(SONG), audio(9_000, 1)).unwrap();
        // A folder with something in it stands where the file should be.
        std::fs::create_dir_all(state.liked_file_path(SONG).join("inside")).unwrap();
        assert!(!state.promote_to_liked(SONG).await);
        assert_eq!(std::fs::read(state.file_path(SONG)).unwrap(), audio(9_000, 1));
        assert!(state.is_cached(SONG));
        std::fs::remove_file(state.file_path(SONG)).unwrap();
        assert_eq!(state.list_cached_urns(), Vec::<String>::new());
    }

    #[tokio::test]
    async fn a_broken_song_is_not_moved_and_a_whole_one_is_not_replaced_by_it() {
        let (_root, state) = folders("halves");
        std::fs::write(state.file_path(SONG), b"OggS, and here it broke off").unwrap();
        assert!(!state.promote_to_liked(SONG).await);
        assert!(!state.file_path(SONG).exists());
        // The protected copy is the broken one: the whole one takes its place.
        std::fs::write(state.liked_file_path(SONG), vec![0; 9_000]).unwrap();
        std::fs::write(state.file_path(SONG), audio(9_000, 2)).unwrap();
        assert!(state.promote_to_liked(SONG).await);
        assert_eq!(std::fs::read(state.liked_file_path(SONG)).unwrap(), audio(9_000, 2));
    }

    #[test]
    fn of_two_copies_the_protected_one_plays_and_a_broken_one_is_thrown_out() {
        let (_root, state) = folders("resolve");
        std::fs::write(state.liked_file_path(SONG), audio(9_000, 1)).unwrap();
        std::fs::write(state.file_path(SONG), audio(9_100, 1)).unwrap();
        assert_eq!(state.resolve_path(SONG), Some(state.liked_file_path(SONG)));
        // A page with an error in place of the song, and a file that is too short to be one.
        for broken in [vec![b'<'; 9_000], audio(8_191, 1), Vec::new()] {
            std::fs::write(state.liked_file_path(SONG), broken).unwrap();
            std::fs::write(cache_metadata_path(&state.liked_file_path(SONG)), b"{}").unwrap();
            assert_eq!(state.resolve_path(SONG), Some(state.file_path(SONG)));
            assert_eq!(names(&state.liked_dir), Vec::<String>::new());
        }
        std::fs::remove_file(state.file_path(SONG)).unwrap();
        assert!(!state.is_cached(SONG) && state.get_cache_entry(SONG).is_none());
    }

    #[test]
    fn a_list_of_songs_names_each_once_and_no_other_files() {
        let (_root, state) = folders("list");
        for dir in [&state.liked_dir, &state.audio_dir] {
            std::fs::write(dir.join(FILE), audio(9_000, 1)).unwrap();
            std::fs::write(dir.join("cover.jpg"), b"picture").unwrap();
            std::fs::write(dir.join(format!("{FILE}.9.part")), b"half").unwrap();
        }
        std::fs::write(state.file_path("soundcloud:tracks:2"), audio(9_000, 1)).unwrap();
        std::fs::write(state.file_path("soundcloud:tracks:3"), b"broken").unwrap();
        let mut urns = state.list_cached_urns();
        urns.sort();
        assert_eq!(urns, [SONG, "soundcloud:tracks:2"]);
        assert!(!state.file_path("soundcloud:tracks:3").exists());
        assert!(state.audio_dir.join("cover.jpg").exists());
    }

    #[test]
    fn each_folder_is_cleared_by_itself() {
        let (_root, state) = folders("clear");
        for dir in [&state.liked_dir, &state.audio_dir] {
            for name in [FILE, META, "soundcloud_tracks_1.audio.9.part", "cover.jpg"] {
                std::fs::write(dir.join(name), audio(9_000, 1)).unwrap();
            }
        }
        assert_eq!((state.cache_size(), state.liked_cache_size()), (9_000, 9_000));
        state.clear_cache();
        assert_eq!(names(&state.audio_dir), ["cover.jpg"]);
        assert_eq!(names(&state.liked_dir).len(), 4);
        state.clear_liked_cache();
        assert_eq!(names(&state.liked_dir), ["cover.jpg"]);
        assert_eq!((state.cache_size(), state.liked_cache_size()), (0, 0));
    }

    /// Songs of 400 KiB each, played so many minutes ago.
    fn played(state: &TrackCacheState, minutes: &[u64]) -> Vec<PathBuf> {
        let put = |(id, ago): (usize, &u64)| {
            let path = state.file_path(&format!("soundcloud:tracks:{id}"));
            std::fs::write(&path, audio(400 * 1024, 1)).unwrap();
            let at = SystemTime::now() - Duration::from_secs(ago * 60);
            let times = FileTimes::new().set_accessed(at).set_modified(at);
            let file = OpenOptions::new().write(true).open(&path).unwrap();
            file.set_times(times).unwrap();
            path
        };
        minutes.iter().enumerate().map(put).collect()
    }

    #[test]
    fn a_full_cache_loses_what_was_played_longest_ago_and_no_more_than_it_must() {
        let (_root, state) = folders("limit");
        let songs = played(&state, &[10, 40, 20, 30]);
        std::fs::write(state.liked_file_path(SONG), audio(2 << 20, 1)).unwrap();
        // Four songs are 1600 KiB; two have to go.
        state.enforce_limit(0, &[]);
        assert_eq!(names(&state.audio_dir).len(), 4, "zero is no limit");
        state.enforce_limit(2, &[]);
        assert_eq!(names(&state.audio_dir).len(), 4, "they fit");
        state.enforce_limit(1, &[]);
        let left: Vec<_> = songs.iter().map(|path| path.exists()).collect();
        assert_eq!(left, [true, false, true, false]);
        assert!(state.liked_file_path(SONG).exists());
    }

    #[test]
    fn a_song_that_was_just_played_outlives_the_others() {
        let (_root, state) = folders("played");
        let songs = played(&state, &[40, 30, 20]);
        state.mark_played("soundcloud:tracks:0");
        state.enforce_limit(1, &[]);
        let left: Vec<_> = songs.iter().map(|path| path.exists()).collect();
        assert_eq!(left, [true, false, true]);
    }

    #[test]
    fn a_download_that_goes_on_keeps_its_draft() {
        let (_root, state) = folders("drafts");
        let (old, new) = (state.audio_dir.join("a.1.part"), state.audio_dir.join("b.2.part"));
        for path in [&old, &new] {
            std::fs::write(path, b"half").unwrap();
        }
        let file = OpenOptions::new().write(true).open(&old).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(31 * 60)).unwrap();
        drop(file);
        state.enforce_limit(1, &[]);
        assert_eq!(names(&state.audio_dir), ["b.2.part"]);
    }

    const SOON: Duration = Duration::from_secs(10);

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn whoever_asks_for_a_song_that_is_just_downloaded_gets_it() {
        let (_root, state) = folders("together");
        for round in 0..2_000 {
            let asked: Vec<_> = (0..4)
                .map(|_| {
                    let state = state.clone();
                    tokio::spawn(async move {
                        state.download_once(SONG, || async { Ok(PathBuf::from(FILE)) }).await
                    })
                })
                .collect();
            for answer in asked {
                let answer = tokio::time::timeout(SOON, answer).await;
                let answer = answer.unwrap_or_else(|_| panic!("round {round}: one waits for ever"));
                assert_eq!(answer.unwrap(), Ok(PathBuf::from(FILE)));
            }
        }
        assert!(state.active.lock().await.is_empty());
    }

    #[tokio::test]
    async fn a_download_is_shared_and_its_failure_is_not_kept() {
        let (_root, state) = folders("shared");
        let (begun, downloads) = (AtomicU64::new(0), 3);
        let ask = || {
            state.download_once(SONG, || async {
                begun.fetch_add(1, Ordering::Relaxed);
                tokio::task::yield_now().await;
                Err("no stream".to_string())
            })
        };
        for _ in 0..downloads {
            let (one, two, three) = tokio::join!(ask(), ask(), ask());
            for answer in [one, two, three] {
                assert_eq!(answer, Err("no stream".to_string()));
            }
        }
        assert_eq!(begun.load(Ordering::Relaxed), downloads);
    }

    #[tokio::test]
    async fn a_download_that_is_called_off_holds_nobody_up() {
        let (_root, state) = folders("called-off");
        let first = tokio::spawn({
            let state = state.clone();
            async move { state.download_once(SONG, std::future::pending).await }
        });
        while state.active.lock().await.is_empty() {
            tokio::task::yield_now().await;
        }
        let waits = tokio::spawn({
            let state = state.clone();
            async move { state.download_once(SONG, || async { Ok(PathBuf::from(FILE)) }).await }
        });
        tokio::task::yield_now().await;
        first.abort();
        let answer = tokio::time::timeout(SOON, waits).await.expect("it still waits");
        assert_eq!(answer.unwrap(), Ok(PathBuf::from(FILE)));
        assert!(state.active.lock().await.is_empty());
    }

    #[tokio::test]
    async fn one_song_written_many_times_at_once_is_whole() {
        let (_root, state) = folders("race");
        let writes = (1..=8_u8).map(|fill| {
            let dir = state.audio_dir.clone();
            tokio::spawn(async move {
                let data = audio(300_000, fill);
                write_bytes_to_cache(&dir, SONG, &data, DownloadSource::Storage, None).await
            })
        });
        for write in writes.collect::<Vec<_>>() {
            assert!(write.await.unwrap().is_ok());
        }
        let data = std::fs::read(state.file_path(SONG)).unwrap();
        assert_eq!(data.len(), 300_000);
        assert!(data[4..].iter().all(|byte| *byte == data[4]), "of one write only");
        assert_eq!(names(&state.audio_dir), [FILE, META]);
        assert_eq!(state.get_cache_entry(SONG).unwrap().source, Some("storage"));
    }

    #[tokio::test]
    async fn a_whole_song_is_not_written_over_and_a_broken_one_is() {
        let (_root, state) = folders("again");
        let write = |data: Vec<u8>| {
            let dir = state.audio_dir.clone();
            async move { write_bytes_to_cache(&dir, SONG, &data, DownloadSource::Storage, None).await }
        };
        std::fs::write(state.file_path(SONG), vec![0; 20_000]).unwrap();
        assert!(write(audio(9_000, 1)).await.is_ok());
        assert!(write(audio(9_500, 2)).await.is_ok());
        assert_eq!(std::fs::read(state.file_path(SONG)).unwrap(), audio(9_000, 1));
        // What is not a song leaves no trace, not even next to a whole one.
        assert!(write(vec![b'<'; 9_000]).await.is_err());
        assert!(write(Vec::new()).await.is_err());
        assert_eq!(names(&state.audio_dir), [FILE, META]);
    }

    #[test]
    fn a_song_plays_without_what_is_known_of_it() {
        let (_root, state) = folders("meta");
        std::fs::write(state.file_path(SONG), audio(9_000, 1)).unwrap();
        // Written by a newer version, broken off, empty.
        for meta in ["", "{", r#"{"source":"carrier-pigeon"}"#, r#"{"more":1}"#, "null"] {
            std::fs::write(state.audio_dir.join(META), meta).unwrap();
            let entry = state.get_cache_entry(SONG).unwrap();
            assert_eq!((entry.source, entry.codec), (None, Some("Opus")), "{meta}");
        }
    }

    /// Another program has the file open and lets nobody read it, as a virus scanner may.
    fn hold(path: &Path) -> impl Drop {
        struct Held {
            #[cfg(windows)]
            _file: std::fs::File,
            #[cfg(unix)]
            path: PathBuf,
        }
        impl Drop for Held {
            fn drop(&mut self) {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    std::fs::set_permissions(&self.path, PermissionsExt::from_mode(0o600)).ok();
                }
            }
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            const FILE_SHARE_DELETE: u32 = 4;
            let mut open = OpenOptions::new();
            let _file = open.read(true).share_mode(FILE_SHARE_DELETE).open(path).unwrap();
            Held { _file }
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(path, PermissionsExt::from_mode(0o000)).unwrap();
            Held { path: path.to_path_buf() }
        }
    }

    #[test]
    fn a_song_that_cannot_be_read_for_a_moment_is_not_thrown_out_when_it_is_asked_for() {
        let (_root, state) = folders("held");
        std::fs::write(state.liked_file_path(SONG), audio(9_000, 1)).unwrap();
        let held = hold(&state.liked_file_path(SONG));
        state.is_cached(SONG);
        drop(held);
        assert!(state.is_cached(SONG));
    }

    #[tokio::test]
    async fn a_song_that_cannot_be_read_for_a_moment_is_never_thrown_out() {
        let (_root, state) = folders("held-everywhere");
        let check = |what: &str, path: &Path| {
            assert!(path.exists(), "{what}");
        };
        let liked = state.liked_file_path(SONG);
        std::fs::write(&liked, audio(9_000, 1)).unwrap();
        let held = hold(&liked);
        assert_eq!(state.list_cached_urns(), [SONG]);
        drop(held);
        check("a list of the songs", &liked);
        let held = hold(&liked);
        assert!(state.promote_to_liked(SONG).await, "it is not downloaded once more");
        drop(held);
        check("all likes are being saved", &liked);
        let other = state.file_path("soundcloud:tracks:2");
        std::fs::write(&other, audio(9_000, 1)).unwrap();
        let held = hold(&other);
        state.promote_to_liked("soundcloud:tracks:2").await;
        drop(held);
        check("a song moves to the likes", &other);
    }

    #[test]
    fn a_storage_that_fails_twice_is_left_alone_until_it_answers() {
        let (_root, state) = folders("storage");
        let (one, two) = ("one.invalid", "two.invalid");
        state.mark_storage_host_failed(one);
        assert!(state.storage_host_available(one), "once is no reason");
        state.mark_storage_host_failed(one);
        assert!(!state.storage_host_available(one));
        assert!(state.storage_host_available(two));
        // A minute later it is asked again, and one more failure is enough to stop.
        let minute_ago = now_secs() - STORAGE_COOLDOWN_SECS;
        state.storage_cooldowns.lock().unwrap().get_mut(one).unwrap().1 = minute_ago;
        assert!(state.storage_host_available(one));
        state.mark_storage_host_failed(one);
        assert!(!state.storage_host_available(one));
        state.mark_storage_host_ok(one);
        assert!(state.storage_host_available(one));
    }
}
