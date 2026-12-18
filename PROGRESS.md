# Integration status

Baseline: [main@2ce6f9a](https://github.com/LazerProOk1/soundcloud_mod/commit/2ce6f9a717081a949b1dd26570b057e4ce922f33). See the [integration pull request and checks](https://github.com/LazerProOk1/soundcloud_mod/pulls?q=is%3Apr+head%3Aintegration%2Freviewed-soundcloud) for the current merge decision, exact tested head and native artifacts. No release tag or signed updater is part of this change.

| Reviewed lane | Tip | Included changes |
| --- | --- | --- |
| docs/project-roadmap | ce1c5bf | Contributor guide, spec, plan, issue inventory ([#14](https://github.com/LazerProOk1/soundcloud_mod/issues/14), [#15](https://github.com/LazerProOk1/soundcloud_mod/issues/15)); not closed as part of this work. |
| refactor/upstream-native | 4f9daf0 | Prefer a supported stereo format on Windows; remember output on reconnect; protect cached playback on device changes; avoid invalid high-frequency EQ filters on low-rate audio. Reject an unreloadable in-progress stream switch instead of unexpectedly stopping playback. |
| feat/bettersoundcloud-ux | 8f7aaeb | Search individual settings controls, use Ctrl/Cmd+F, clear with Escape; do not unmount controls when filtering. |
| fix/reliability-and-cleanup | 124fc0a | Artwork retries and fallback, distinguish user cancellation from host failure, isolate likes/session state, extend settings backup and avoid creating an extra plain-text auth backup. |
| feat/spicy-lyrics-experience | 5d6e8cd | Enhanced-LRC real word timing, labelled opt-in estimate for line-only lyrics, local LRC opening, reduced-motion and RTL support. No commercial lyrics provider added. |
| tests/independent-regressions | 52e836b | Six baseline queue contracts and four independently written failing cases. |
| fix/queue-timer-regressions | e1819e3 | Stop on empty Previous, preserve cleared shuffled queue, exclude future activity, stop once at track end. |
| refactor/legacy-branches-consolidation | 9b8769b | Retain SoundWave fallback tracks, responsive settings navigation, translated idle player, centered command palette. [Decisions for all eleven historical patches](docs/legacy-branch-decisions.md); no historical ref deleted. |

Both sets of settings and locale changes coexist. The native and UX lanes use project-specific implementations; the existing fork and SoundCloud-Desktop use MIT, BetterSoundCloud uses MIT, and no AGPL source, artwork, service access or runtime dependency from Spicy Lyrics was imported. No extra credentials, Tauri capabilities or signing keys required.

## Verification

- Combined frontend: Node 24.24.0, frozen dependency versions; TypeScript and Vite production build passed. Biome CI passed (warnings remain, no rules disabled). One CSS-direction lint error was fixed using explicit LTR/RTL gradients.
- The four regressions are unchanged from 52e836b. A test discovery entry point imports their original module into normal CI. From `desktop/`: `node --experimental-strip-types --test src/lib/__tests__/*.test.ts` (78 passed, 0 skipped); `node --experimental-strip-types --test tests/independent/known-regressions.test.ts` (the same four, not 4 additional).
- Required native gates on the pull request: Rust `cargo test --lib`, Windows MSI/NSIS + portable ZIP, Linux deb/AppImage/rpm. PR check jobs, not TS/Vite output, are the source of truth for platform results. CI artifacts are unsigned test builds, retained for five days; not a published release. A real sound card/output hot-swap and live SoundCloud login are not covered by automated checks.

## Run on a Windows PC

Install Git, Node.js 22.15+ (22 LTS line), pnpm 10 (`npm install --global pnpm@10`), Rust stable via rustup (MSVC toolchain), Visual Studio 2022 Build Tools with **Desktop development with C++** and a current Windows SDK, and Microsoft Edge WebView2 Runtime. Reopen PowerShell after installation.

```powershell
git clone https://github.com/LazerProOk1/soundcloud_mod.git
cd soundcloud_mod/desktop
pnpm install --frozen-lockfile
pnpm tauri dev
```

These commands use main after integration. To try the candidate **before** merge, insert `git switch integration/reviewed-soundcloud` after changing directories. For an optimized Windows binary without installer/updater signing, run `pnpm tauri build --no-bundle` in `desktop/`; find the compiled EXE in `src-tauri/target/release/`. Opening Vite in a regular browser will not start the native audio engine. The configured external API must be reachable for online playback.

On Ubuntu, install Git/Node/pnpm/Rust and the WebKitGTK 4.1, Ayatana AppIndicator, librsvg and ALSA development packages as in [.github/workflows/ci.yml](.github/workflows/ci.yml), plus the standard C/C++ toolchain, pkg-config, cmake and OpenSSL development headers. Then use the same clone, install and `pnpm tauri dev` commands in a graphical desktop session.

## Artwork follow-up (#14)

- The report shows missing covers in the Windows 1.4.2 track table but supplies no image URLs or
  request outcomes. The newer main/preview already retry regular SoundCloud CDN failures.
- On `32b84b8`, regressions reproduce the remaining cases: a cover already routed by `art()` had
  no recovery if the cache failed, and size formatting could rewrite a directory or a query
  instead of a SoundCloud artwork filename. The follow-up gives the app's cache URLs one retry
  at their original source and preserves non-CDN and query URLs.
- From `desktop/`: `node --experimental-strip-types --test src/lib/__tests__/*.test.ts` (86 pass),
  TypeScript/Vite production build and Biome CI pass. The tests exercise both Windows-style
  loopback and Mac custom-scheme URL routing with fixtures. Windows installer and a personal
  Mac account/network were not used; the issue remains open.
- Production `/liked` was opened in Chromium on Linux with synthetic Tauri IPC and all external
  responses intercepted: a pre-routed cover recovered after a cache failure, and a genuinely
  unavailable cover stopped retrying. In Windows-style routing the CDN resize also recovered via
  the cached small variant. Mac-style URL routing was simulated here; the earlier preview's
  separate WKWebView check covers its native protocol.

## Background pagination follow-up (candidate #19)

- One successful bulk likes page followed by a persistently failing second page started another
  pagination cycle. An undefined hook setting also overrode the app's one-retry default.
- Shared automatic pagination now honors the configured retry count and stops on a failed next
  page. Liked Tracks and playlists keep the loaded rows and let the user retry the failed page.
  An owned playlist cannot be reordered or have tracks removed while its list is partial.
- With fake IPC and all external responses blocked, the production Home route asked for pages
  `[0, 1, 1, 1, 1, 1, 1]` on `d8e5246`; the unchanged browser test now observes `[0, 1, 1]`,
  then an explicit retry in Liked Tracks appends page 1 exactly once.
  Run `python scripts/check-likes-pagination.py desktop/dist` after building the frontend
  (Python Playwright + Chromium; override the executable via `CHROMIUM_EXECUTABLE`).
- 86 TypeScript/JavaScript tests, TypeScript/Vite and Biome CI passed. The browser test is
  synthetic and does not establish that this bug caused the reported MacBook slowness.
