# Global playback shortcuts

Open **Settings → Global shortcuts** in the desktop app. All shortcuts start unset. Enter a chord like `Ctrl+Shift+Numpad2` and apply it. On macOS, `Cmd` is an alias for `Super`. Ordinary typing keys and Shift-only chords are rejected. A rejected registration leaves the previous chord in place. If a saved chord is unavailable on the next launch, its row shows it as inactive; clear it or retry with a different chord.

- Play/pause and Next use the existing player and do not open or focus the window. Ordinary media keys continue to work. A shortcut is ignored while the app itself is focused on an editable control. It does not listen for arbitrary keys.
- Like adds the current track to Likes; it does not unlike. Add to playlist requires you to choose a playlist you own first; the choice is tied to the account that selected it. It won't write with missing/partial playlist data, if the account changes, or if it detects an intervening edit. The service supplies a full-list update rather than an atomic append, so don't edit the same playlist concurrently in another client.
- Requires a running native client on Windows, macOS or Linux/X11. Linux Wayland (including XWayland within a Wayland session) is disabled; OS-reserved chords and compositor behavior vary. Settings are local to the device.

### Verify a native build

1. Use a disposable account/playlist. Start playback, assign `Ctrl+Shift+Numpad2` (or a suitable Cmd chord), press it in another application and with SoundCloud in the tray. Check there is one action without focus changes. Hold and release the key.
2. Try the same shortcut on a second action and a shortcut already owned by another app. Check the original binding remains active. Clear it, restart the app and confirm it is not restored.
3. Select an owned test playlist; add the current track twice from another window. Check only one entry is appended and prior track order is preserved. Switch accounts while saving and confirm the old account's destination cannot be used.

Automated tests: `cd desktop && node --experimental-strip-types --test src/lib/__tests__/global-playback-shortcuts.test.ts`; then `cd src-tauri && cargo test --lib app::global_shortcuts`.
