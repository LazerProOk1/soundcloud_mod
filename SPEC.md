# SoundCloud Mod: product and acceptance criteria

This is a desktop music player for Windows and Linux. It is not a backend or a browser extension.
The baseline is [`2ce6f9a`](https://github.com/LazerProOk1/soundcloud_mod/commit/2ce6f9a717081a949b1dd26570b057e4ce922f33);
the following describes that baseline and the checks for this integration. A feature-branch mockup,
a closed PR or a proposal is not evidence that a feature shipped.

| Area | Where to start | Existing behavior to preserve |
| --- | --- | --- |
| App shell and views | [App.tsx](desktop/src/App.tsx), [layout](desktop/src/components/layout/) | Route between library, search, settings and player without restarting audio. Both locales remain usable. |
| Playback | [audio bridge](desktop/src/lib/audio.ts), [native audio](desktop/src-tauri/src/audio/) | Native playback, seeking, EQ and media controls. Handle missing output devices without hanging the UI. |
| Offline files and artwork | [track cache](desktop/src-tauri/src/track_cache/), [network](desktop/src-tauri/src/network/), [image routing](desktop/src/lib/asset-url.ts) | Play locally available tracks offline; preserve protected files. An unavailable cover should degrade gracefully. |
| Accounts and library | [stores](desktop/src/stores/), [API client](desktop/src/lib/api-client.ts), [queries](desktop/src/lib/hooks.ts) | Likes and downloads belong to the active account. Leaving a screen is not evidence that a server is offline. |
| Lyrics and appearance | [music components](desktop/src/components/music/), [lyrics selection](desktop/src/lib/lrclib.ts), [styles](desktop/src/index.css) | Synced lyrics, artwork-driven surfaces and alternate panel styles already exist. New UI must justify the difference rather than duplicate these. |
| Persistence | [settings](desktop/src/stores/settings.ts), [profile schema](desktop/src/lib/backup-schema.ts) | Existing profiles and preferences survive upgrades. Portable exports must not contain login secrets. |
| Distribution | [CI](.github/workflows/ci.yml), [release workflow](.github/workflows/release.yml) | Frontend build, Rust tests, native executable, installer and signed release are different deliverables. |

## User-reported issues and acceptance

- [#14: covers missing](https://github.com/LazerProOk1/soundcloud_mod/issues/14) reports Windows installer **v1.4.2**, not a reproduction on the current source. For a fix, test direct CDN success, a failed direct request followed by a bounded fallback, and terminal failure. A real Windows run is needed to say the original report was reproduced.
- [#15: global controls](https://github.com/LazerProOk1/soundcloud_mod/issues/15) asks for configurable combinations outside the app, including likes and playlists. [Native media events](desktop/src-tauri/src/audio/media_controls.rs) are not equivalent to arbitrary global shortcuts. Do not mark the request done based on existing media keys.
- Where a change affects navigation cancellation, account switching or profile export, use fixtures for an aborted read, an A→B switch without restart, or a fresh-store export/import round trip, respectively. Navigation must not mark a healthy backend unreachable; no retained account-A likes may appear in account B; custom EQ definitions should travel with their selected preset.
- UX changes must work by keyboard, respect reduced motion and a non-glass presentation, and include English and Russian labels. Keep native controls and frontend state synchronized. Report explicitly if only a browser or static check was possible.

The client uses external music services; this repository does not control their availability. This scope does not include credentials, ad-hoc network circumvention, publishing signed releases or folding in all experimental branches.
