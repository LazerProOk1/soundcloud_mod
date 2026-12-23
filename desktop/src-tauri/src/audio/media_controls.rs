use std::time::Duration;

use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata as SmtcMetadata, MediaPlayback, MediaPosition,
    PlatformConfig,
};
use tauri::{AppHandle, Emitter, Manager};

use crate::audio::state::AudioState;
use crate::audio::types::MediaCmd;

pub fn start_media_controls(app: &AppHandle) {
    let handle = app.clone();
    let (tx, rx) = std::sync::mpsc::channel::<MediaCmd>();

    let state = app.state::<AudioState>();
    *state.media_tx.lock().unwrap() = Some(tx);

    std::thread::Builder::new()
        .name("media-controls".into())
        .spawn(move || {
            #[cfg(not(target_os = "windows"))]
            let hwnd = None;

            #[cfg(target_os = "windows")]
            let hwnd = {
                handle.get_webview_window("main").and_then(|window| {
                    use raw_window_handle::HasWindowHandle;

                    window
                        .window_handle()
                        .ok()
                        .and_then(|handle| match handle.as_raw() {
                            raw_window_handle::RawWindowHandle::Win32(handle) => {
                                Some(handle.hwnd.get() as *mut std::ffi::c_void)
                            }
                            _ => None,
                        })
                })
            };

            let config = PlatformConfig {
                display_name: "SoundCloud Mod",
                dbus_name: "soundcloud_desktop",
                hwnd,
            };

            let mut controls = match MediaControls::new(config) {
                Ok(controls) => controls,
                Err(error) => {
                    eprintln!("[MediaControls] Failed to create: {:?}", error);
                    return;
                }
            };

            let event_handle = handle.clone();
            controls
                .attach(move |event: MediaControlEvent| match event {
                    MediaControlEvent::Play => {
                        event_handle.emit("media:play", ()).ok();
                    }
                    MediaControlEvent::Pause => {
                        event_handle.emit("media:pause", ()).ok();
                    }
                    MediaControlEvent::Toggle => {
                        event_handle.emit("media:toggle", ()).ok();
                    }
                    MediaControlEvent::Next => {
                        event_handle.emit("media:next", ()).ok();
                    }
                    MediaControlEvent::Previous => {
                        event_handle.emit("media:prev", ()).ok();
                    }
                    MediaControlEvent::SetPosition(MediaPosition(pos)) => {
                        event_handle.emit("media:seek", pos.as_secs_f64()).ok();
                    }
                    MediaControlEvent::Seek(dir) => {
                        let offset = match dir {
                            souvlaki::SeekDirection::Forward => 10.0,
                            souvlaki::SeekDirection::Backward => -10.0,
                        };
                        event_handle.emit("media:seek-relative", offset).ok();
                    }
                    _ => {}
                })
                .ok();

            loop {
                match rx.recv() {
                    Ok(MediaCmd::SetMetadata {
                        title,
                        artist,
                        cover_url,
                        duration_secs,
                    }) => {
                        #[cfg(target_os = "macos")]
                        let cover_url = cover_url.and_then(|url| local_cover(&handle, &url));
                        controls
                            .set_metadata(SmtcMetadata {
                                title: Some(&title),
                                artist: Some(&artist),
                                cover_url: cover_url.as_deref(),
                                duration: if duration_secs > 0.0 {
                                    Some(Duration::from_secs_f64(duration_secs))
                                } else {
                                    None
                                },
                                ..Default::default()
                            })
                            .ok();
                    }
                    Ok(MediaCmd::SetPlaying(playing)) => {
                        let state = handle.state::<AudioState>();
                        let pos = state
                            .player
                            .lock()
                            .unwrap()
                            .as_ref()
                            .map(|player| player.get_pos())
                            .unwrap_or_default();
                        let progress = Some(MediaPosition(pos));
                        let playback = if playing {
                            MediaPlayback::Playing { progress }
                        } else {
                            MediaPlayback::Paused { progress }
                        };
                        controls.set_playback(playback).ok();
                    }
                    Ok(MediaCmd::SetPosition(secs)) => {
                        let state = handle.state::<AudioState>();
                        let is_playing = state
                            .player
                            .lock()
                            .unwrap()
                            .as_ref()
                            .map(|player| !player.is_paused() && !player.empty())
                            .unwrap_or(false);
                        let progress = Some(MediaPosition(Duration::from_secs_f64(secs)));
                        let playback = if is_playing {
                            MediaPlayback::Playing { progress }
                        } else {
                            MediaPlayback::Paused { progress }
                        };
                        controls.set_playback(playback).ok();
                    }
                    Err(_) => break,
                }
            }
        })
        .expect("failed to spawn media-controls thread");
}

/// souvlaki hands the cover URL straight to `NSImage initWithContentsOfURL:` and then messages
/// the result without a nil check, so any cover macOS cannot load (a proxied URL, a 404, an
/// unsupported format) aborts the app. Download it first and pass a local file only when the
/// bytes are an image NSImage reads; otherwise the track simply shows no artwork.
#[cfg(target_os = "macos")]
fn local_cover(app: &AppHandle, url: &str) -> Option<String> {
    let bytes = tauri::async_runtime::block_on(async {
        // A stalled CDN must not hold back the media keys served by this thread.
        let request = reqwest::Client::new().get(url).timeout(Duration::from_secs(4));
        let resp = request.send().await.ok()?.error_for_status().ok()?;
        resp.bytes().await.ok()
    })?;
    if !is_supported_image(&bytes) {
        return None;
    }
    let dir = app.path().app_cache_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    let path = dir.join("now-playing-cover");
    std::fs::write(&path, &bytes).ok()?;
    Some(format!("file://{}", path.to_str()?))
}

#[cfg(any(target_os = "macos", test))]
fn is_supported_image(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xFF, 0xD8, 0xFF])
        || bytes.starts_with(b"\x89PNG")
        || (bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP")
}

#[cfg(test)]
mod tests {
    use super::is_supported_image;

    #[test]
    fn recognises_cover_formats() {
        assert!(is_supported_image(&[0xFF, 0xD8, 0xFF, 0xE0]));
        assert!(is_supported_image(b"\x89PNG\r\n\x1a\n"));
        assert!(is_supported_image(b"RIFF\0\0\0\0WEBPVP8 "));
        assert!(!is_supported_image(b"<html>not an image</html>"));
        assert!(!is_supported_image(&[]));
    }
}
