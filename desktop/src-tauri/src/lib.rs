mod app;
mod audio;
mod discord;
mod import;
mod network;
mod shared;
mod track_cache;
mod voice;

pub use voice::run_if_asked;

use std::sync::{Arc, Mutex};
use tauri::Manager;

// ── Windows 11: управление скруглением углов окна (DWM) ───────────────────────
// DWMWCP_DONOTROUND=1 → квадратные углы (для мини-плеера с плотным фоном)
// DWMWCP_DEFAULT=0    → системные скругления (для основного окна)
#[cfg(target_os = "windows")]
#[link(name = "Dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: *mut std::ffi::c_void,
        dw_attribute: u32,
        pv_attribute: *const std::ffi::c_void,
        cb_attribute: u32,
    ) -> i32;
}

#[cfg(target_os = "macos")]
#[link(name = "objc", kind = "dylib")]
extern "C" {
    fn sel_registerName(name: *const std::ffi::c_char) -> *const std::ffi::c_void;
    fn objc_msgSend();
}

/// Shows or hides the close, minimize and zoom buttons of macOS. The mini player has no room for
/// them, and a window without decorations would lose its round corners and its shadow.
#[tauri::command]
fn set_window_buttons(window: tauri::WebviewWindow, shown: bool) {
    #[cfg(target_os = "macos")]
    {
        use std::ffi::c_void;
        type Button = unsafe extern "C" fn(*mut c_void, *const c_void, usize) -> *mut c_void;
        type Hide = unsafe extern "C" fn(*mut c_void, *const c_void, i8);
        let Ok(ns_window) = window.ns_window() else {
            return;
        };
        // Commands that are not async run on the main thread, where AppKit wants its calls.
        unsafe {
            let button: Button = std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let hide: Hide = std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            for kind in 0..3 {
                let found = button(
                    ns_window,
                    sel_registerName(c"standardWindowButton:".as_ptr()),
                    kind,
                );
                if !found.is_null() {
                    hide(
                        found,
                        sel_registerName(c"setHidden:".as_ptr()),
                        i8::from(!shown),
                    );
                }
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, shown);
}

#[tauri::command]
fn set_window_corner_preference(window: tauri::WebviewWindow, round: bool) {
    #[cfg(target_os = "windows")]
    {
        use raw_window_handle::{HasWindowHandle, RawWindowHandle};
        const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
        const DWMWCP_DEFAULT: u32 = 0; // системные (Win11 = ~8px)
        const DWMWCP_ROUNDSMALL: u32 = 3; // небольшое скругление

        let Ok(handle) = window.window_handle() else {
            return;
        };
        let RawWindowHandle::Win32(h) = handle.as_raw() else {
            return;
        };
        let hwnd = h.hwnd.get() as *mut std::ffi::c_void;
        let pref: u32 = if round {
            DWMWCP_DEFAULT
        } else {
            DWMWCP_ROUNDSMALL
        };
        unsafe {
            DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &pref as *const u32 as *const std::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
    // no-op on macOS/Linux
    #[cfg(not(target_os = "windows"))]
    let _ = (window, round);
}

use discord::DiscordState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    app::diagnostics::install_early_panic_hook();
    let builder = tauri::Builder::default();

    builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("scproxy", |_ctx, request, responder| {
            let Some(state) = network::proxy::STATE.get() else {
                responder.respond(
                    http::Response::builder()
                        .status(503)
                        .body(b"not ready".to_vec())
                        .unwrap(),
                );
                return;
            };
            state.rt_handle.spawn(async move {
                responder.respond(network::proxy::handle_uri(request).await);
            });
        })
        .setup(move |app| {
            app::global_shortcuts::init(app.handle());
            app.manage(app::window_memory::WindowMemory::default());
            if let Some(w) = app.get_webview_window("main") {
                app::window_memory::restore(&w);
            }
            // The window starts hidden (tauri.conf.json); a login launch with --minimized
            // leaves it in the tray, anything else shows it right away.
            if !app::startup::started_minimized() {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                }
            }
            let cache_dir = app
                .path()
                .app_cache_dir()
                .expect("failed to resolve app cache dir");
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");

            let audio_dir = cache_dir.join("audio");
            std::fs::create_dir_all(&audio_dir).ok();

            let liked_audio_dir = cache_dir.join("audio_liked");
            std::fs::create_dir_all(&liked_audio_dir).ok();

            let assets_dir = cache_dir.join("assets");
            std::fs::create_dir_all(&assets_dir).ok();

            let wallpapers_dir = cache_dir.join("wallpapers");
            std::fs::create_dir_all(&wallpapers_dir).ok();

            let images_dir = data_dir.join("images");
            std::fs::create_dir_all(&images_dir).ok();

            let http_client = Arc::new(network::outside::Outside::new(|| {
                reqwest::Client::builder()
                    .connect_timeout(std::time::Duration::from_secs(5))
                    .timeout(std::time::Duration::from_secs(20))
            }));
            let rt = tokio::runtime::Runtime::new().expect("failed to create tokio runtime");

            network::proxy::STATE
                .set(network::proxy::State {
                    assets_dir,
                    http_client: http_client.clone(),
                    // A video is read for as long as it plays: only silence ends it.
                    video_client: network::outside::Outside::new(|| {
                        reqwest::Client::builder()
                            .connect_timeout(std::time::Duration::from_secs(5))
                            .read_timeout(std::time::Duration::from_secs(30))
                    }),
                    rt_handle: rt.handle().clone(),
                })
                .ok();

            network::image_cache::STATE
                .set(network::image_cache::ImageCache::new(
                    images_dir,
                    http_client,
                ))
                .ok();

            let servers = rt.block_on(network::server::start_all(wallpapers_dir));

            std::thread::spawn(move || {
                rt.block_on(std::future::pending::<()>());
            });

            app.manage(Arc::new(servers));
            app::diagnostics::install_panic_hook(app.handle());
            app::diagnostics::mark_session_started(app.handle());
            app::diagnostics::start_linux_fd_monitor(app.handle());
            app.manage(Arc::new(DiscordState {
                client: Mutex::new(None),
            }));

            let mut track_cache_state = track_cache::init(audio_dir, liked_audio_dir);
            track_cache_state.set_app_handle(app.handle().clone());
            app.manage(track_cache_state);

            let audio_state = audio::init(app.handle().clone());
            let analyser_buffer = audio_state.analyser_buffer.clone();
            app.manage(audio_state);
            audio::start_tick_emitter(app.handle());
            audio::start_media_controls(app.handle());
            audio::start_default_output_monitor(app.handle());
            audio::start_fft_thread(app.handle().clone(), analyser_buffer);

            app::tray::setup_tray(app).expect("failed to setup tray");
            app::diagnostics::log_native(app.handle(), "INFO", "[Startup] ready");

            Ok(())
        })
        .on_window_event(|window, event| {
            let main = window.label() == "main";
            match event {
                tauri::WindowEvent::CloseRequested { api, .. }
                    if !app::soundcloud::owns(window.label()) =>
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
                tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) if main => {
                    app::window_memory::notice(window);
                }
                // Also when it is hidden or the computer is shut down with the app running.
                tauri::WindowEvent::Focused(false) if main => {
                    app::window_memory::save(window.app_handle());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            app::global_shortcuts::begin_playback_shortcuts,
            app::global_shortcuts::register_playback_shortcut,
            app::global_shortcuts::unregister_playback_shortcut,
            set_window_corner_preference,
            set_window_buttons,
            network::server::get_server_ports,
            network::outside::set_proxy,
            app::diagnostics::diagnostics_log,
            app::update::can_self_update,
            app::update::restart_app,
            app::tray::tray_update,
            app::tray::tray_state,
            app::tray::tray_menu_size,
            app::tray::tray_menu_action,
            app::soundcloud::soundcloud_sign_in,
            app::soundcloud::soundcloud_like,
            app::soundcloud::soundcloud_show,
            app::soundcloud::soundcloud_rest,
            app::soundcloud::soundcloud_forget,
            app::startup::autostart_get,
            app::startup::autostart_set,
            discord::discord_connect,
            discord::discord_disconnect,
            discord::discord_set_activity,
            discord::discord_clear_activity,
            audio::audio_load_file,
            audio::audio_load_stream,
            audio::audio_set_next,
            audio::audio_clear_next,
            audio::audio_play,
            audio::audio_pause,
            audio::audio_stop,
            audio::audio_seek,
            audio::audio_set_volume,
            audio::audio_set_handoff_fade,
            audio::audio_analyze_track,
            audio::audio_fit_lyrics,
            audio::audio_place_lyrics,
            voice::voice_files,
            voice::voice_install,
            voice::voice_remove,
            voice::voice_hear,
            voice::voice_place_lyrics,
            audio::audio_set_analyser,
            audio::audio_set_playback_rate,
            audio::audio_set_eq,
            audio::audio_set_normalization,
            audio::audio_set_metadata,
            audio::audio_set_playback_state,
            audio::audio_set_media_position,
            audio::audio_list_devices,
            audio::audio_switch_device,
            audio::audio_set_follow_default_output,
            audio::audio_set_lyrics_timeline,
            audio::audio_clear_lyrics_timeline,
            audio::save_track_to_path,
            import::import_fetch_link,
            import::import_fetch_yandex_likes,
            track_cache::track_ensure_cached,
            track_cache::track_get_cache_info,
            track_cache::track_get_cache_infos,
            track_cache::track_preload,
            track_cache::track_cache_size,
            track_cache::track_liked_cache_size,
            track_cache::track_clear_cache,
            track_cache::track_clear_liked_cache,
            track_cache::track_list_cached,
            track_cache::track_remove_cached,
            track_cache::track_cache_from_fallback,
            track_cache::wave_ytm_radio,
            track_cache::site_list,
            track_cache::site_playlist,
            track_cache::track_mark_played,
            track_cache::track_enforce_cache_limit,
            track_cache::track_cache_likes,
            track_cache::track_cache_likes_running,
            track_cache::track_cancel_cache_likes,
            network::image_cache::image_cache_size,
            network::image_cache::image_cache_clear,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = &event
            {
                app::tray::show_main(app);
            }
            if let tauri::RunEvent::Exit = event {
                app::window_memory::save(app);
                app::diagnostics::mark_session_ended(app);
            }
        });
}
