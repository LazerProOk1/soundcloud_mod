# Lyrics and settings persistence

Scope: desktop `main@917ffd6`, not the marketing site or an installed release.
On the reviewed PR #21 branch the lyrics panel was the same blob as main;
PR #23 had a distinct UI but the same keyed pane, local estimate toggle and
three explicit resets. Neither PR was used as the runtime baseline.

## Findings

| Impact | User action → incorrect result before this patch | Fix / boundary |
|---|---|---|
| High, normal playback | Open lyrics from the microphone, enable **Animate ≈ / Анимация ≈**, press Next between two line-timed songs. On the next song the button was off and the rendered words were gone. | Keep the opt-in in the existing desktop profile’s settings; keep track-specific data in the keyed pane. Manual lookup, importing an LRC or restoring provider text can no longer clear the preference. |
| Medium, profile portability | JSON export/import silently omitted **Word by word**, the **hide variants** discovery filter, **crossfade curve**, **crossfade on skip**, **keep albums**, and **show liked playlists in sidebar**. | Include those six existing preferences plus the new opt-in in the explicit allowlist. Reject malformed values for this group without replacing working settings. Old backups omitting a key leave its current value untouched. |
| No change warranted | Whole-line, approximate and provider-timed display; loading and no-text states; panel, tab, splitter, open artwork, in-progress search or file read. | These are availability, navigation or track-local state, not grounds for saving a new animation setting. Local imports do not silently become the next song’s lyrics. Do not store file contents, search terms or URNs in the settings store. |

The default for approximate timing remains **off**. A track with provider word
timings uses the independent **Word by word** choice. Plain text or an
instrumental has no word timing control; its absence is **not** a preference change.
The GPU visualizer is an independent setting; reduced motion remains respected.
This is the existing local desktop/WebView profile scope: separate profiles are
isolated, but switching music accounts inside one installation is not an
account-specific preferences migration. No credentials or external service needed.

## Audit coverage and limits

- Compared the explicit `settings.ts:partialize` and portable JSON allowlist:
  previously 42 persisted preferences, 36 exported; now 43 and 43 respectively.
  Reviewed settings entry points for interface/theme/fonts, player, EQ, crossfade,
  cache, Discord, discovery, language, startup and sidebar; local state for
  progress, dialogs, in-progress input and native output-device discovery is not
  automatically a user preference. The player independently persists queue/volume/
  repeat/shuffle/speed/pitch. Queue, current track and account records are not
  added to the settings allowlist.
- In the actual rendered panel on synthetic data, compared the *entire* 43-field
  settings payload before/after fast queue transitions and stale LRC completion.
  Existing schema 21 migration and same-version schema 22 merge preserve prior
  choices, defaulting the new key to false. This is not a claim that every
  control in every screen was manually clicked, or that malformed values in
  every unrelated old setting were validated.
- No video-backdrop control exists at this baseline. Integration must test
  available → unavailable → available video independently, ensuring those
  states do not write the animation settings. The test injects the native audio
  boundary only; real Rodio playback, WKWebView on the owner’s Mac, the signed
  binary and a live provider account were not verified.
- Independent reproduction: on the test-only commit before the fix, run the
  browser scenario below. A track change must fail on **aria-pressed false**
  rather than on unavailable network/data. On the fixed tree, the identical
  assertion must pass. Inspect both aria state and actual per-word markup.
  For native acceptance, repeat with two line-timed tracks, then a plain track
  and an enhanced LRC; reopen the binary using the same profile.

## Repeat the checks

From `desktop/` with the locked frontend dependencies installed:

    node --experimental-strip-types --test src/lib/__tests__/*.test.ts
    node --experimental-strip-types --test tests/independent/known-regressions.test.ts
    pnpm exec biome ci src/
    pnpm build
    pnpm dev

In another terminal, with Python Playwright and its Chromium installed:

    python3 tests/lyrics-preferences/regression.py
    python3 tests/lyrics-preferences/profile_edges.py
    python3 tests/lyrics-preferences/cold_restart.py

`SC_TEST_URL` defaults to http://127.0.0.1:1420; `CHROMIUM` optionally selects an
installed executable. Synthetic per-track data is seeded at the query boundary;
real panel buttons, parser, queue, browser storage and audio event handlers are
exercised. All remote requests from the test pages are blocked. The manual/auto
playback scenarios intentionally allow the remaining time on a synthetic 30-second
track to elapse; sending "ended" immediately after a seek would test a *false*
end-of-track event which the real player correctly rejects.
