# Browser regression suites

These drive the production React bundle in Chromium with a synthetic Tauri boundary: no SoundCloud account,
network or audio device. They do not replace a look at the native window on Windows, Linux and macOS.

Setup: `python3 -m venv .venv && .venv/bin/pip install playwright && .venv/bin/playwright install chromium`.
`CHROMIUM_EXECUTABLE` (or `CHROMIUM` for the dev-server suites) picks another Chromium.

## Against a build (CI runs these)

Run `pnpm build` in `desktop/`, then from the repository root `python <script> desktop/dist`:

| Script | Checks |
| --- | --- |
| `desktop/tests/soundwave/check-wave-start.py` | Starting the wave while it loads: plays once, cancels, times out. |
| `desktop/tests/soundwave/check-wave-retune.py` | Changing the wave settings never undoes a manual pause. |
| `desktop/tests/soundwave/check-radio-budget.py` | One radio batch from page one, one after the whole library. |
| `scripts/check-likes-pagination.py` | A failed likes page stops the paging and can be retried. |
| `scripts/check-playlist-append.py` | Adding a track never sends an incomplete playlist. |
| `desktop/tests/panels/check-broken-panel.py` | A panel that breaks leaves the page and the player alone. |
| `desktop/tests/lists/check-list-actions.py` | Search in a list, a song that is there twice, its name in the queue, moving it with the arrow keys, the ring of covers of the likes. |
| `desktop/tests/proxy/check-proxy.py` | With the listener's proxy on nothing leaves the window past it; its fields; the sign-in page. |

On macOS run them one at a time: Python's test server queues only five connections, so a parallel page load can hang
on the loading screen.

## Against the dev server

Run `pnpm dev --port 1439` in `desktop/`, then with `SC_TEST_URL=http://127.0.0.1:1439` run the scripts in
`tests/lyrics-preferences/` (lyrics animation, LRC files, profiles) and `tests/lyrics-video/` (local video background;
`verify.py` makes its clip with FFmpeg, or takes the MP4 in `SC_VIDEO_FILE`; `storage.py` checks how many clips are kept).

## Unit tests with made-up borders

`src/lib/__tests__/` runs the real modules of the app; `fixtures/app.ts` puts a made-up network, disk and native part
around them, and `fixtures/mount.ts` presses one button without a page.

A test marked `todo` (in Rust `#[ignore]`) holds the right behaviour of something that is still wrong; the mark says what.
It does not fail the run. Whoever corrects the mistake takes the mark off in the same change:

```bash
node --experimental-strip-types --test --test-reporter=tap src/lib/__tests__/*.test.ts | grep "TODO"
```

A line that begins with `ok` there is a mistake that is already corrected.

## Other

- `independent/` — queue and sleep timer contracts, plain Node tests ([README](independent/README.md)).
- `macos-shell/` — page used by `scripts/check-macos-window.sh` in the macOS workflow.
