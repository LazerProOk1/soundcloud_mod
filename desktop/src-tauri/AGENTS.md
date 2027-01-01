# The native side (Rust)

What holds everywhere, from commands to commits, is in the [root rules](../../AGENTS.md).

## Where things are

| Folder of `src/` | What it does |
| --- | --- |
| `audio/` | Sound: `engine.rs` (load, play, pause, seek, fades), `player.rs` and `mixer.rs` (sources), `decode.rs`, `eq.rs`, `loudness.rs`, `analysis.rs` (silence and the ending), `device.rs` and `state.rs` (output), `tick.rs` (place and end of a song), `lyric_fit.rs` |
| `track_cache/` | Songs on the disk: `state.rs` (limits, protected likes, downloads), `live.rs` (a file that still grows), `sc_anon/` (SoundCloud without a server), `youtube.rs`, `zaycev.rs` |
| `voice/` | Where the words of a text are sung: GigaAM through ONNX Runtime in a separate process |
| `network/` | Image cache, `scproxy`, the listener's proxy |
| `app/` | Window, tray, diagnostics, shortcuts, the window of soundcloud.com for likes |
| `discord/`, `import/`, `shared/` | Discord card, playlists by link, atomic files |

`track_cache/state.rs`, `audio/engine.rs` and `voice/place.rs` are over a thousand lines: find the function first, then read
only that part.

## Rules

- A command is a thin function in `commands.rs` that calls a plain one; register it in `lib.rs`. New code outside of commands
  and start-up takes values instead of an `AppHandle`, so that a test needs no window.
- Decisions of the player (what plays next, when, from where) move to a crate of their own in 3.0. Before adding one to
  `audio/`, read [docs/core.md](../../docs/core.md).
- Files are written through `shared/atomic_file.rs` (`.tmp` + rename). `finalize_temp` in `track_cache/state.rs` is special:
  leave it. Path-traversal guards stay.
- `tauri dev` restarts the app after any change under `src-tauri/`, and the music stops. Batch the edits while someone listens.
- The first build of `tauri dev` takes tens of minutes: run it in the background.

## Checks

```bash
cargo test --lib audio::engine   # one module while you work
cargo test --lib
cargo clippy --all-targets
```

CI runs clippy with `--locked -- -D warnings`. A test marked `#[ignore]` with a reason holds the right behaviour of a mistake
that is not corrected yet: whoever corrects it takes the mark off.
