/// Whether this install can replace itself with the updater: the NSIS install (its
/// `uninstall.exe` sits next to the binary), AppImage and an app that was moved out of its disk
/// image on macOS. The portable ZIP, MSI and distro packages (DEB/RPM/Flatpak) keep the "open the
/// release page" notice.
#[tauri::command]
pub fn can_self_update() -> bool {
    #[cfg(target_os = "windows")]
    {
        std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| dir.join("uninstall.exe").exists()))
            .unwrap_or(false)
    }
    #[cfg(target_os = "linux")]
    {
        std::env::var_os("APPIMAGE").is_some()
    }
    #[cfg(target_os = "macos")]
    {
        std::env::current_exe().is_ok_and(|exe| is_installed_bundle(&exe))
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
    {
        false
    }
}

/// A disk image is read-only, and macOS runs an app that was not moved out of the downloads from a
/// read-only copy of its own.
#[cfg(target_os = "macos")]
fn is_installed_bundle(exe: &std::path::Path) -> bool {
    let path = exe.to_string_lossy();
    path.contains(".app/Contents/MacOS/")
        && !path.contains("/AppTranslocation/")
        && !path.starts_with("/Volumes/")
}

/// Restarts into the freshly installed version (the Windows installer relaunches by itself).
#[tauri::command]
pub fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::is_installed_bundle;
    use std::path::Path;

    #[test]
    fn only_an_installed_bundle_updates_itself() {
        let updates = |path| is_installed_bundle(Path::new(path));
        assert!(updates("/Applications/SoundCloud Mod.app/Contents/MacOS/soundcloud-desktop"));
        assert!(updates("/Users/me/Applications/SoundCloud Mod.app/Contents/MacOS/app"));
        assert!(!updates("/Volumes/SoundCloud Mod/SoundCloud Mod.app/Contents/MacOS/app"));
        assert!(!updates(
            "/private/var/folders/x/T/AppTranslocation/1/d/SoundCloud Mod.app/Contents/MacOS/app"
        ));
        assert!(!updates("/Users/me/soundcloud_mod/desktop/src-tauri/target/debug/app"));
    }
}
