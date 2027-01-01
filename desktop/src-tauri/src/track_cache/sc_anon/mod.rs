//! Direct anon download from the SoundCloud public API v2.
//!
//! Mirrors the streaming server's `anon` flow but performs every request
//! straight from the user's machine — no proxy hops. Used as a fallback
//! between local storage and the streaming server: if the user can reach
//! SoundCloud directly, we save a round trip to our infra.

mod hls;
mod playlist;
mod profile;

use bytes::Bytes;
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::AppHandle;
use tokio::sync::{Mutex, RwLock};

use crate::app::diagnostics::log_native;
use crate::network::outside::Outside;
pub use hls::Sink;
use hls::{download_hls_full, download_progressive};
pub use profile::{SiteEntry, SiteList};

const SC_BASE_URL: &str = "https://soundcloud.com";
const SC_API_V2: &str = "https://api-v2.soundcloud.com";
const SC_USER_AGENT: &str =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/// Best first; "abr_sq" is listed for many tracks and answers 404 for all of them.
const PRESET_ORDER: &[&str] = &["aac_256k", "aac_160k", "mp3_1_0", "opus_0_0"];
const LAST_PRESET: &str = "abr_sq";

/// Circuit breaker: trip after this many consecutive network failures so users
/// behind a regulator that blocks SC don't pay 1.5s connect-timeout per track.
const FAIL_THRESHOLD: u8 = 5;
const COOLDOWN_SECS: u64 = 60;

/// Minimum interval between homepage scrapes to coalesce concurrent refreshes.
const CLIENT_ID_MIN_REFRESH: Duration = Duration::from_secs(30);

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn looks_like_resource_gone(err: &str) -> bool {
    err.contains("404")
}

/// Build the URL for resolving a transcoding, appending client_id and
/// optionally track_authorization (required for policy-gated tracks).
fn build_transcoding_target(
    transcoding_url: &str,
    client_id: &str,
    track_authorization: Option<&str>,
) -> String {
    let sep = if transcoding_url.contains('?') {
        "&"
    } else {
        "?"
    };
    let mut target = format!("{transcoding_url}{sep}client_id={client_id}");
    if let Some(auth) = track_authorization.filter(|a| !a.is_empty()) {
        target.push_str("&track_authorization=");
        target.push_str(auth);
    }
    target
}

#[derive(Debug, serde::Deserialize)]
pub struct TranscodingFormat {
    pub protocol: Option<String>,
}

#[derive(Debug, serde::Deserialize)]
pub struct Transcoding {
    pub url: String,
    pub preset: Option<String>,
    /// "hq", "sq" or "lq" (96 kbit/s and less).
    pub quality: Option<String>,
    pub snipped: Option<bool>,
    pub format: Option<TranscodingFormat>,
}

#[derive(Debug, serde::Deserialize)]
pub struct TrackMedia {
    pub transcodings: Option<Vec<Transcoding>>,
}

#[derive(Debug, serde::Deserialize)]
pub struct ResolvedTrack {
    /// Milliseconds.
    pub full_duration: Option<f64>,
    pub media: Option<TrackMedia>,
    pub track_authorization: Option<String>,
}

#[derive(Debug, serde::Deserialize)]
struct TranscodingResolveResponse {
    url: String,
}

impl Transcoding {
    fn is_progressive(&self) -> bool {
        self.format.as_ref().and_then(|f| f.protocol.as_deref()) == Some("progressive")
    }

    fn is_low(&self) -> bool {
        self.quality.as_deref() == Some("lq") || self.preset.as_deref() == Some(LAST_PRESET)
    }
}

/// How much sound to ask SoundCloud for.
#[derive(Clone, Copy, PartialEq)]
pub enum Taste {
    /// The richest copy, or word that there is only a low one.
    Good,
    /// The richest copy, a low one included.
    Any,
    /// The lightest copy: the listener saves traffic.
    Light,
}

/// What SoundCloud had for the listener.
pub enum AnonStream {
    Audio(Bytes),
    /// There is a copy, but a low one, and `Taste::Good` did not take it. With the length of the
    /// song in seconds: a richer copy from elsewhere may be of an older upload.
    OnlyLow(Option<f64>),
    /// Geo-blocked, encrypted, preview-only.
    Nothing,
}

/// Caches a public `client_id` extracted from soundcloud.com homepage hydration.
/// Includes a circuit breaker so users with SC blocked don't eat connect-timeouts
/// on every track.
pub struct AnonClient {
    client: Arc<Outside>,
    client_id: Arc<RwLock<Option<String>>>,
    fail_count: Arc<AtomicU8>,
    cooldown_until: Arc<AtomicU64>,
    app_handle: OnceLock<AppHandle>,
    /// Coalesces concurrent client_id refreshes: stores the last time a refresh
    /// actually ran so rapid concurrent callers reuse the cached id.
    refresh_gate: Mutex<Option<Instant>>,
}

impl AnonClient {
    pub fn new(client: Arc<Outside>) -> Self {
        Self {
            client,
            client_id: Arc::new(RwLock::new(None)),
            fail_count: Arc::new(AtomicU8::new(0)),
            cooldown_until: Arc::new(AtomicU64::new(0)),
            app_handle: OnceLock::new(),
            refresh_gate: Mutex::new(None),
        }
    }

    pub fn set_app_handle(&self, handle: AppHandle) {
        let _ = self.app_handle.set(handle);
    }

    fn log(&self, level: &str, msg: String) {
        let line = format!("[SCAnon] {msg}");
        match level {
            "ERROR" | "WARN" => eprintln!("{line}"),
            _ => println!("{line}"),
        }
        if let Some(app) = self.app_handle.get() {
            log_native(app, level, &line);
        }
    }

    fn in_cooldown(&self) -> bool {
        self.cooldown_until.load(Ordering::Relaxed) > now_secs()
    }

    fn note_success(&self) {
        self.fail_count.store(0, Ordering::Relaxed);
        self.cooldown_until.store(0, Ordering::Relaxed);
    }

    fn note_failure(&self) {
        let count = self.fail_count.fetch_add(1, Ordering::Relaxed) + 1;
        if count >= FAIL_THRESHOLD {
            self.cooldown_until
                .store(now_secs() + COOLDOWN_SECS, Ordering::Relaxed);
            self.fail_count.store(0, Ordering::Relaxed);
            self.log(
                "WARN",
                format!("circuit open — skipping anon for {COOLDOWN_SECS}s"),
            );
        }
    }

    /// Fetch the full audio bytes for a track URN.
    /// `Err` is reserved for network failures and feeds the circuit breaker.
    pub async fn get_stream(
        &self,
        track_urn: &str,
        taste: Taste,
        progress: &dyn hls::Sink,
    ) -> Result<AnonStream, String> {
        if self.in_cooldown() {
            return Ok(AnonStream::Nothing);
        }
        let result = self.do_get_stream(track_urn, taste, progress).await;
        match &result {
            Ok(AnonStream::Nothing) => {}
            Ok(_) => self.note_success(),
            Err(_) => self.note_failure(),
        }
        result
    }

    async fn do_get_stream(
        &self,
        track_urn: &str,
        taste: Taste,
        progress: &dyn hls::Sink,
    ) -> Result<AnonStream, String> {
        let track_id = track_urn.rsplit(':').next().unwrap_or(track_urn);

        let track = match self.get_track_by_id(track_id).await {
            Ok(t) => t,
            Err(e) => {
                self.log("WARN", format!("get track failed: {e}"));
                return Err(e);
            }
        };

        let secs = track.full_duration.map(|ms| ms / 1000.0);
        let mut track_auth = track.track_authorization.clone();
        let transcodings = track.media.as_ref().and_then(|m| m.transcodings.as_ref());

        // No transcodings? refresh client_id once and retry the lookup.
        let transcodings_owned;
        let transcodings: &[Transcoding] = match transcodings {
            Some(t) if !t.is_empty() => t.as_slice(),
            _ => {
                self.log(
                    "INFO",
                    format!("no transcodings for {track_id}, refreshing client_id"),
                );
                let prev_id = self.client_id.read().await.clone();
                let new_id = self.invalidate_and_refresh(prev_id.as_deref()).await?;
                if prev_id.as_deref() == Some(new_id.as_str()) {
                    return Ok(AnonStream::Nothing);
                }
                let retry_track = match self.get_track_by_id(track_id).await {
                    Ok(t) => t,
                    Err(e) => {
                        self.log("WARN", format!("retry get track failed: {e}"));
                        return Err(e);
                    }
                };
                track_auth = retry_track.track_authorization.clone();
                transcodings_owned = retry_track
                    .media
                    .and_then(|m| m.transcodings)
                    .unwrap_or_default();
                if transcodings_owned.is_empty() {
                    self.log(
                        "INFO",
                        format!("still no transcodings for {track_id} after refresh"),
                    );
                    return Ok(AnonStream::Nothing);
                }
                transcodings_owned.as_slice()
            }
        };

        match self
            .stream_from_transcodings(transcodings, taste, track_auth.as_deref(), progress)
            .await
        {
            Ok(AnonStream::OnlyLow(_)) => Ok(AnonStream::OnlyLow(secs)),
            Ok(found) => Ok(found),
            Err(e) if e.starts_with("__auth_required__") => {
                let reason = e.trim_start_matches("__auth_required__");
                self.log(
                    "INFO",
                    format!("track {track_id} requires auth, skipping anon: {reason}"),
                );
                Ok(AnonStream::Nothing)
            }
            Err(e) => {
                self.log(
                    "WARN",
                    format!("stream failed for {track_id}, refreshing client_id: {e}"),
                );
                let prev_id = self.client_id.read().await.clone();
                let new_id = self.invalidate_and_refresh(prev_id.as_deref()).await?;
                if prev_id.as_deref() == Some(new_id.as_str()) {
                    return Err(e);
                }
                let retry_track = match self.get_track_by_id(track_id).await {
                    Ok(t) => t,
                    Err(e2) => {
                        self.log("WARN", format!("retry get track failed: {e2}"));
                        return Err(e2);
                    }
                };
                let retry_auth = retry_track.track_authorization.clone();
                let retry_transcodings = retry_track
                    .media
                    .and_then(|m| m.transcodings)
                    .unwrap_or_default();
                if retry_transcodings.is_empty() {
                    return Ok(AnonStream::Nothing);
                }
                match self
                    .stream_from_transcodings(
                        &retry_transcodings,
                        taste,
                        retry_auth.as_deref(),
                        progress,
                    )
                    .await
                {
                    Err(e2) if e2.starts_with("__auth_required__") => Ok(AnonStream::Nothing),
                    other => other,
                }
            }
        }
    }

    async fn stream_from_transcodings(
        &self,
        transcodings: &[Transcoding],
        taste: Taste,
        track_auth: Option<&str>,
        progress: &dyn hls::Sink,
    ) -> Result<AnonStream, String> {
        let mut ranked = ranked_transcodings(transcodings, taste == Taste::Light);
        let nothing = if taste == Taste::Good && ranked.iter().any(|t| t.is_low()) {
            ranked.retain(|t| !t.is_low());
            AnonStream::OnlyLow(None)
        } else {
            AnonStream::Nothing
        };
        if ranked.is_empty() {
            return Ok(nothing);
        }

        let mut last_err: Option<String> = None;
        let mut all_failures_are_auth = true;
        // If every failure looks like a 404 (resource gone / DRM), treat as
        // `Nothing` instead of burning the circuit breaker.
        let mut only_resource_gone = true;

        for t in ranked {
            let is_progressive = t.is_progressive();

            let media_url = match self.resolve_transcoding_url(&t.url, None, track_auth).await {
                // A resolved URL that then fails to download is marked below.
                Ok(u) => u,
                Err(e) => {
                    let is_auth_err =
                        e.contains("HTTP 404") || e.contains("HTTP 403") || e.contains("HTTP 401");
                    if !is_auth_err {
                        all_failures_are_auth = false;
                    }
                    if !looks_like_resource_gone(&e) {
                        only_resource_gone = false;
                    }
                    last_err = Some(format!(
                        "resolve {} failed: {e}",
                        t.preset.as_deref().unwrap_or("?")
                    ));
                    continue;
                }
            };

            let result = if is_progressive {
                download_progressive(&self.client.now(), &media_url, progress).await
            } else {
                download_hls_full(&self.client.now(), &media_url, progress).await
            };

            match result {
                Ok(data) => return Ok(AnonStream::Audio(data)),
                Err(e) => {
                    all_failures_are_auth = false;
                    if !looks_like_resource_gone(&e) {
                        only_resource_gone = false;
                    }
                    last_err = Some(format!(
                        "{} ({}) failed: {e}",
                        t.preset.as_deref().unwrap_or("?"),
                        if is_progressive { "progressive" } else { "hls" },
                    ));
                }
            }
        }

        let msg = last_err.unwrap_or_else(|| "all anon transcodings failed".into());

        // All failures were 404s (DRM/monetized track, not a network error): the caller falls
        // through without tripping the breaker. So it does when a low copy is still to be asked.
        if only_resource_gone || matches!(nothing, AnonStream::OnlyLow(_)) {
            return Ok(nothing);
        }

        if all_failures_are_auth {
            return Err(format!("__auth_required__{msg}"));
        }

        Err(msg)
    }

    /// Resolves a soundcloud.com URL (track / playlist) into its api-v2 JSON.
    pub async fn resolve_url(&self, url: &str) -> Result<serde_json::Value, String> {
        let client_id = self.get_client_id().await?;
        self.client
            .now()
            .get("https://api-v2.soundcloud.com/resolve")
            .query(&[("url", url), ("client_id", client_id.as_str())])
            .header("User-Agent", SC_USER_AGENT)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| format!("soundcloud resolve: {e}"))?
            .json()
            .await
            .map_err(|e| format!("soundcloud resolve: {e}"))
    }

    async fn get_client_id(&self) -> Result<String, String> {
        {
            let cached = self.client_id.read().await;
            if let Some(ref id) = *cached {
                return Ok(id.clone());
            }
        }
        self.coalesced_refresh(None).await
    }

    async fn invalidate_and_refresh(&self, failed_id: Option<&str>) -> Result<String, String> {
        self.coalesced_refresh(failed_id).await
    }

    /// Coalesces concurrent refresh calls: if a fresh scrape ran within
    /// CLIENT_ID_MIN_REFRESH, return the cached id instead of re-scraping.
    async fn coalesced_refresh(&self, failed_id: Option<&str>) -> Result<String, String> {
        let mut gate = self.refresh_gate.lock().await;
        if let Some(last) = *gate {
            let cached = self.client_id.read().await;
            if let Some(ref id) = *cached {
                if last.elapsed() < CLIENT_ID_MIN_REFRESH || failed_id.is_some_and(|f| f != id) {
                    return Ok(id.clone());
                }
            }
        }
        let id = self.fetch_client_id().await?;
        *gate = Some(Instant::now());
        Ok(id)
    }

    async fn fetch_client_id(&self) -> Result<String, String> {
        let html = self
            .client
            .now()
            .get(SC_BASE_URL)
            .header("User-Agent", SC_USER_AGENT)
            .send()
            .await
            .map_err(|e| format!("fetch sc home: {e}"))?
            .text()
            .await
            .map_err(|e| format!("read sc home body: {e}"))?;

        let client_id = extract_client_id_from_hydration(&html)
            .ok_or_else(|| "Failed to extract SoundCloud client_id from page".to_string())?;

        let mut cached = self.client_id.write().await;
        *cached = Some(client_id.clone());
        self.log("INFO", "refreshed public client_id".to_string());
        Ok(client_id)
    }

    async fn get_track_by_id(&self, track_id: &str) -> Result<ResolvedTrack, String> {
        self.fetch_api(&format!("{SC_API_V2}/tracks/{track_id}"))
            .await
    }

    /// Asks the public API; when it fails, once more with a new `client_id`, if there is one.
    async fn fetch_api<T: serde::de::DeserializeOwned>(&self, url: &str) -> Result<T, String> {
        let client_id = self.get_client_id().await?;
        let target = build_transcoding_target(url, &client_id, None);

        match self.fetch_json(&target).await {
            Ok(answer) => Ok(answer),
            Err(first_err) => {
                let new_id = self.invalidate_and_refresh(Some(&client_id)).await?;
                if new_id == client_id {
                    return Err(first_err);
                }
                self.fetch_json(&build_transcoding_target(url, &new_id, None))
                    .await
            }
        }
    }

    async fn resolve_transcoding_url(
        &self,
        transcoding_url: &str,
        explicit_client_id: Option<&str>,
        track_authorization: Option<&str>,
    ) -> Result<String, String> {
        let client_id = match explicit_client_id {
            Some(id) => id.to_string(),
            None => self.get_client_id().await?,
        };
        let target = build_transcoding_target(transcoding_url, &client_id, track_authorization);

        match self.fetch_json::<TranscodingResolveResponse>(&target).await {
            Ok(r) => Ok(r.url),
            Err(first_err) if explicit_client_id.is_none() => {
                let new_id = self.invalidate_and_refresh(Some(&client_id)).await?;
                if new_id == client_id {
                    return Err(first_err);
                }
                let retry = build_transcoding_target(transcoding_url, &new_id, track_authorization);
                self.fetch_json::<TranscodingResolveResponse>(&retry)
                    .await
                    .map(|r| r.url)
            }
            Err(e) => Err(e),
        }
    }

    async fn fetch_json<T: serde::de::DeserializeOwned>(&self, url: &str) -> Result<T, String> {
        let resp = self
            .client
            .now()
            .get(url)
            .header("User-Agent", SC_USER_AGENT)
            .send()
            .await
            .map_err(|e| format!("request: {e}"))?;

        let status = resp.status();
        if !status.is_success() {
            return Err(format!("HTTP {status}"));
        }
        resp.json::<T>().await.map_err(|e| format!("decode: {e}"))
    }
}

/// Drops previews and encrypted copies, then ranks the rest: the richest first, or the lightest
/// for a listener who saves traffic. Of equals a progressive one goes first (one GET instead of
/// many segments).
fn ranked_transcodings(transcodings: &[Transcoding], lightest_first: bool) -> Vec<&Transcoding> {
    let mut ranked: Vec<&Transcoding> = transcodings
        .iter()
        .filter(|t| {
            let protocol = t.format.as_ref().and_then(|f| f.protocol.as_deref());
            !protocol.unwrap_or("").contains("encrypted")
                && !t.snipped.unwrap_or(false)
                && !t.url.contains("/preview")
        })
        .collect();
    ranked.sort_by_key(|t| {
        let preset = t.preset.as_deref().unwrap_or("");
        let grade = match t.quality.as_deref() {
            Some("hq") => 0,
            Some("lq") => 2,
            _ => 1,
        };
        (
            preset == LAST_PRESET,
            if lightest_first { 2 - grade } else { grade },
            PRESET_ORDER
                .iter()
                .position(|known| *known == preset)
                .unwrap_or(PRESET_ORDER.len()),
            !t.is_progressive(),
        )
    });
    ranked
}

/// Pull `client_id` out of `window.__sc_hydration` on the SC homepage.
fn extract_client_id_from_hydration(html: &str) -> Option<String> {
    static PATTERN: &str =
        r#""hydratable"\s*:\s*"apiClient"\s*,\s*"data"\s*:\s*\{\s*"id"\s*:\s*"([^"]+)""#;
    let re = regex::Regex::new(PATTERN).ok()?;
    let caps = re.captures(html)?;
    caps.get(1).map(|m| m.as_str().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn offered(list: &[(&str, &str, &str)]) -> Vec<Transcoding> {
        list.iter()
            .map(|(preset, protocol, quality)| Transcoding {
                url: format!("https://api-v2.soundcloud.com/media/{preset}/{protocol}"),
                preset: Some(preset.to_string()),
                quality: Some(quality.to_string()),
                snipped: Some(false),
                format: Some(TranscodingFormat {
                    protocol: Some(protocol.to_string()),
                }),
            })
            .collect()
    }

    fn presets(list: &[Transcoding], lightest_first: bool) -> Vec<&str> {
        ranked_transcodings(list, lightest_first)
            .iter()
            .map(|t| t.preset.as_deref().unwrap())
            .collect()
    }

    #[test]
    fn the_richest_copy_goes_first_and_the_lightest_for_economy() {
        let all = offered(&[
            ("abr_sq", "hls", "sq"),
            ("aac_96k", "hls", "lq"),
            ("mp3_1_0", "progressive", "sq"),
            ("aac_160k", "hls", "sq"),
            ("aac_256k", "hls", "hq"),
        ]);
        assert_eq!(
            presets(&all, false),
            ["aac_256k", "aac_160k", "mp3_1_0", "aac_96k", "abr_sq"]
        );
        assert_eq!(presets(&all, true)[0], "aac_96k");
    }

    #[test]
    fn encrypted_copies_and_previews_are_never_taken() {
        let mut all = offered(&[
            ("aac_256k", "ctr-encrypted-hls", "hq"),
            ("aac_160k", "cbc-encrypted-hls", "sq"),
            ("aac_160k", "hls", "sq"),
        ]);
        all[2].snipped = Some(true);
        assert!(ranked_transcodings(&all, false).is_empty());
    }

    #[test]
    fn a_track_with_a_small_copy_only_is_told_from_the_others() {
        let low = offered(&[("aac_96k", "hls", "lq"), ("abr_sq", "hls", "sq")]);
        assert!(low.iter().all(Transcoding::is_low));
        assert!(!offered(&[("aac_160k", "hls", "sq")])[0].is_low());
    }

    #[test]
    fn build_transcoding_target_with_auth() {
        let url = build_transcoding_target(
            "https://api-v2.soundcloud.com/media/abc",
            "cid123",
            Some("tok456"),
        );
        assert!(url.contains("client_id=cid123"));
        assert!(url.contains("track_authorization=tok456"));
    }

    #[test]
    fn build_transcoding_target_without_auth() {
        let url =
            build_transcoding_target("https://api-v2.soundcloud.com/media/abc", "cid123", None);
        assert!(url.contains("client_id=cid123"));
        assert!(!url.contains("track_authorization"));
    }

    #[test]
    fn build_transcoding_target_empty_auth() {
        let url = build_transcoding_target(
            "https://api-v2.soundcloud.com/media/abc",
            "cid123",
            Some(""),
        );
        assert!(!url.contains("track_authorization"));
    }

    #[test]
    fn build_transcoding_target_existing_query() {
        let url = build_transcoding_target(
            "https://api-v2.soundcloud.com/media/abc?foo=bar",
            "cid",
            Some("tok"),
        );
        assert!(url.contains("&client_id=cid"));
        assert!(url.contains("&track_authorization=tok"));
    }
}
