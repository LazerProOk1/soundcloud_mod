//! OS grabs only for explicitly configured chords. No keyboard listener or webview plugin ACL.
use std::{collections::HashSet, sync::Mutex};
use tauri::{ipc::Channel, AppHandle, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Default)]
struct Registrations(Mutex<HashSet<u32>>);

// Four supported actions, plus one slot for a transactional replacement.
const REGISTRATION_LIMIT: usize = 5;

#[cfg(target_os = "linux")]
fn platform_supported() -> bool {
    let session = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
    let x_display = std::env::var_os("DISPLAY").is_some_and(|display| !display.is_empty());
    let wayland = session.eq_ignore_ascii_case("wayland")
        || (!session.eq_ignore_ascii_case("x11") && std::env::var_os("WAYLAND_DISPLAY").is_some());
    x_display && !wayland
}

#[cfg(not(target_os = "linux"))]
fn platform_supported() -> bool {
    true
}

pub fn init(app: &AppHandle) {
    if platform_supported() {
        // A missing graphical backend must not break app startup or ordinary media keys.
        match app.plugin(tauri_plugin_global_shortcut::Builder::new().build()) {
            Ok(()) => {
                app.manage(Registrations::default());
            }
            Err(err) => eprintln!("[shortcuts] Desktop hotkey backend unavailable: {err}"),
        }
    }
}

fn allowed(window: &WebviewWindow) -> bool {
    if window.label() != "main" {
        return false;
    }
    let Ok(url) = window.url() else {
        return false;
    };
    #[cfg(debug_assertions)]
    if window
        .config()
        .build
        .dev_url
        .as_ref()
        .is_some_and(|dev| url.origin() == dev.origin())
    {
        return true;
    }
    matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    )
}

fn parse(accelerator: &str) -> Result<Shortcut, &'static str> {
    let (mods, key) = accelerator.rsplit_once('+').ok_or("invalid")?;
    let allowed_mods = ["Control", "Alt", "Shift", "Super"];
    let mut previous = None;
    for modifier in mods.split('+') {
        let index = allowed_mods
            .iter()
            .position(|&m| m == modifier)
            .ok_or("invalid")?;
        if previous.is_some_and(|prev| prev >= index) {
            return Err("invalid");
        }
        previous = Some(index);
    }
    let letter = key
        .strip_prefix("Key")
        .is_some_and(|s| s.len() == 1 && s.as_bytes()[0].is_ascii_uppercase());
    let digit = key
        .strip_prefix("Digit")
        .or_else(|| key.strip_prefix("Numpad"))
        .is_some_and(|s| s.len() == 1 && s.as_bytes()[0].is_ascii_digit());
    let function = key
        .strip_prefix('F')
        .and_then(|s| s.parse::<u8>().ok())
        .is_some_and(|n| (1..=12).contains(&n));
    if accelerator.len() > 80 || !(letter || digit || function) {
        return Err("invalid");
    }
    let shortcut: Shortcut = accelerator.parse().map_err(|_| "invalid")?;
    if !shortcut
        .mods
        .intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER)
    {
        return Err("invalid");
    }
    Ok(shortcut)
}

/// All callers are async: the OS plugin schedules the registration onto Tauri's main loop.
#[tauri::command]
pub async fn begin_playback_shortcuts(window: WebviewWindow) -> bool {
    if !allowed(&window) {
        return false;
    }
    let Some(state) = window.try_state::<Registrations>() else {
        return false;
    };
    let Ok(mut active) = state.0.lock() else {
        return false;
    };
    // A restart of the main webview replaces its old, disconnected IPC channels.
    let global = window.global_shortcut();
    if global.unregister_all().is_err() {
        return false;
    }
    active.clear();
    true
}

#[tauri::command]
pub async fn register_playback_shortcut(
    window: WebviewWindow,
    accelerator: String,
    pressed: Channel<()>,
) -> Result<(), &'static str> {
    if !allowed(&window) {
        return Err("unavailable");
    }
    let state = window.try_state::<Registrations>().ok_or("unavailable")?;
    let mut active = state.0.lock().map_err(|_| "unavailable")?;
    let shortcut = parse(&accelerator)?;
    let global = window.global_shortcut();
    if active.len() >= REGISTRATION_LIMIT || active.contains(&shortcut.id()) {
        return Err("conflict");
    }
    global
        .on_shortcut(shortcut, move |_app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                let _ = pressed.send(());
            }
        })
        .map_err(|_| "conflict")?;
    active.insert(shortcut.id());
    Ok(())
}

#[tauri::command]
pub async fn unregister_playback_shortcut(
    window: WebviewWindow,
    accelerator: String,
) -> Result<(), &'static str> {
    if !allowed(&window) {
        return Err("unavailable");
    }
    let state = window.try_state::<Registrations>().ok_or("unavailable")?;
    let mut active = state.0.lock().map_err(|_| "unavailable")?;
    let shortcut = parse(&accelerator)?;
    if active.contains(&shortcut.id()) {
        window
            .global_shortcut()
            .unregister(shortcut)
            .map_err(|_| "unregister")?;
        active.remove(&shortcut.id());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_global_shortcut::Code;

    #[test]
    fn native_registration_uses_the_physical_key_including_numpad() {
        assert_eq!(parse("Control+Shift+Numpad2").unwrap().key, Code::Numpad2);
        assert_eq!(parse("Alt+Digit2").unwrap().key, Code::Digit2);
        assert_eq!(parse("Super+KeyK").unwrap().key, Code::KeyK);
    }

    #[test]
    fn native_boundary_rejects_unmodified_and_out_of_scope_keys() {
        for invalid in [
            "Numpad2",
            "Shift+KeyA",
            "Control+Alt+Control+KeyP",
            "Control+MediaPlayPause",
            "Alt+KeyAA",
        ] {
            assert!(parse(invalid).is_err(), "{invalid}");
        }
    }
}
