# Integration plan

Baseline: [`main@2ce6f9a`](https://github.com/LazerProOk1/soundcloud_mod/commit/2ce6f9a717081a949b1dd26570b057e4ce922f33).
The preflight fetched all remote refs before opening the work branches. Besides `main`, the existing
`feature/macos-liquid-glass` and `feature/macos-listening-room` both pointed to `1fff17a`
(9 commits ahead, 27 behind); `feature/spotify-redesign` pointed to `b8fbcc2` (6 ahead, 27 behind).
Those comparisons count commits relative to this baseline, not unique features. Preserve the branches;
the two macOS tips are identical and none is an automatic merge candidate.

## Parallel ownership

| Branch | Write scope | Delivery |
| --- | --- | --- |
| `docs/project-roadmap` | Root AGENTS, SPEC, PLAN, PROGRESS | Document actual architecture, scope, baseline and verification rules. |
| `refactor/upstream-native` | Rust audio/native shell/network transport and related tests; not cache, auth or shared config | Compare [SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop) to existing code. Adopt demonstrably useful, compatible fixes; record provenance and limitations. |
| `feat/bettersoundcloud-ux` | UI components, pages, styles, UI-specific hooks and both locale files | Compare [BetterSoundCloud](https://github.com/AlirezaKJ/BetterSoundCloud) and the existing design branches. Select missing useful interactions. Preserve existing player and accessibility behavior. |
| `fix/reliability-and-cleanup` | Frontend library, stores and regression tests; not the visual component tree | Trace cover fallback, cancellation, account isolation and profile export. Remove dead code only with evidence. |
| `feat/spicy-lyrics-experience` | Lyrics component, timing decoder, CSS, locale keys and fixtures | Original Enhanced-LRC rendering and optional local import. |
| `tests/independent-regressions` | Independent queue contracts and fixtures | Freeze observable behavior, including genuinely failing baseline checks. |
| `fix/queue-timer-regressions` | Player, sleep timer, listening stats | Correct production behavior without modifying the independent checks. |
| `refactor/legacy-branches-consolidation` | Selective legacy ports | See [per-commit decision log](docs/legacy-branch-decisions.md). |
| `integration/reviewed-soundcloud` | Combined diffs, conflicts, final PROGRESS and launch instructions | Independent reviewer only, after isolated branches are ready. |

Each lane starts from the same commit, rather than the previous lane's working tree. Coordinate changes to a shared type, new dependency or release/host configuration explicitly before editing. A reference feature already present in the fork needs comparison, not another implementation. Never copy unlicensed code or reference-app assets.

## Integration gates

1. Review the content and base of each submitted tip, including tests and the account/data boundaries in [SPEC.md](SPEC.md). Resolve overlaps on the integration branch; do not rewrite someone else's branch.
2. Run frontend lint, type-check/build and unit tests on the **combined tree**. Run native crate tests and build a release-mode desktop executable. Record toolchain, host and actual commands; do not equate TypeScript success with a native build.
3. Exercise changes through the desktop entry point where possible. Record which platform, whether external network/audio was available, and what was simulated. Do not require personal credentials.
4. Record the results, unresolved issues and exact lane SHAs in [PROGRESS.md](PROGRESS.md); refresh `origin/main` before promoting. Do not force-push, publish a tag or use signing credentials for this integration. If required gates cannot run, report that instead of calling the build verified.

## Artwork recovery follow-up

For [issue #14](https://github.com/LazerProOk1/soundcloud_mod/issues/14), develop and test
`fix/artwork-recovery-14` from the Mac preview candidate `32b84b8`. Limit edits to image URL
formatting and recovery plus regression tests; preserve the existing native endpoints and the
preview's normal CDN-to-cache-to-smaller sequence. Do not equate synthetic input with the
reporter's Windows installer or close the issue without a real-device retest.

## Background pagination follow-up

Start `fix/stop-likes-pagination-retries` from candidate `d8e5246` (#19). Own the shared
pagination hook, Liked/Playlist track-list recovery controls, translations and their regression.
Keep successful pages intact and leave the separate SoundWave play/queue behavior unchanged.
