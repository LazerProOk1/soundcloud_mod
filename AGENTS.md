# SoundCloud Mod (`LazerProOk1/soundcloud_mod`)

Desktop SoundCloud client built with **Tauri 2**, **React 19 + TypeScript + Tailwind CSS 4**, and a **Rust** audio/cache engine (`desktop/`). The app talks to an external API (`API_BASE` /
`STREAMING_BASE` in `desktop/src/lib/constants.ts`); no server code lives in this repo.

## Commands

```bash
# Frontend (run from desktop/)
pnpm install --frozen-lockfile
pnpm biome ci src/                                                   # Lint & format check (single-quoted, 2-space, 100-col)
pnpm build                                                           # tsc --noEmit + Vite bundle
node --experimental-strip-types --test src/lib/__tests__/*.test.ts   # Includes sealed player regressions (Node 22.15+)
pnpm tauri dev                                                       # Full desktop hot-reload
pnpm tauri build --no-bundle                                         # Release-mode executable; no signed updater artifacts

# Rust desktop crate (run from desktop/src-tauri/)
# macOS: brew install opus, then LIBOPUS_LIB_DIR="$(brew --prefix opus)/lib" LIBOPUS_STATIC=1 LIBOPUS_NO_PKG=1
cargo test --lib
cargo clippy --all-targets
```

### Environment gotchas

- **The UI only runs inside Tauri.** Opening `http://localhost:1420` in a normal browser gives a black screen
  (`invoke` is undefined). To drive the real window, start `tauri dev` with
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` (Windows) and attach over CDP.
- **First `tauri dev` build is slow** (tens of minutes for the Rust crate); run it in the background.
- **In a git worktree** whose `node_modules` is a symlink, `pnpm <script>` tries to reinstall and aborts.
  Call binaries directly (`node_modules/.bin/biome`, `tsc`, `vite`) or override `beforeDevCommand` with
  `--config '{"build":{"beforeDevCommand":"node node_modules/vite/bin/vite.js"}}'`.
- **`tauri dev` restarts the app** when anything under `src-tauri/` changes, and editing a locale JSON
  reloads the page: both stop playback. Batch such edits when someone is listening.

## Docs

- [README.md](README.md) (English) and [README.ru.md](README.ru.md) (Russian) — the same page in two languages; change both together.
  Their banner, buttons and chart are drawn from [docs/banner.html](docs/banner.html) and [docs/readme-art.html](docs/readme-art.html).
- [docs/SPEC.md](docs/SPEC.md) — product boundaries and observable acceptance criteria.
- [CHANGELOG.md](CHANGELOG.md) (English) and [CHANGELOG.ru.md](CHANGELOG.ru.md) (Russian) — what users get in the next
  release. Every user-visible change adds a line to both, under "Unreleased" and "Не выпущено".
- `docs/releases/vX.Y.Z.md` — the notes of a release: in Russian, then all of it in English inside
  `<details open><summary><b>In English</b></summary>`. The update window shows the part in the language of the app
  (`desktop/src/lib/release-notes.ts`).
- [desktop/tests/README.md](desktop/tests/README.md) — the browser regression suites and how to run them.
- [docs/macos.md](docs/macos.md) — building and running on macOS.
- [docs/duplicates.md](docs/duplicates.md) — the same thing written in several places: what differs, what goes wrong, in
  what order to merge it. Look there before touching likes, dislikes, playlists or the matching of titles.
- [docs/licenses.md](docs/licenses.md) — every library in the app with the text of its license. Made by
  `node scripts/licenses.mjs`; run it after adding or updating a dependency. Code, fonts and models taken from elsewhere
  are in [NOTICE.md](NOTICE.md).
- [docs/plan.md](docs/plan.md) and [docs/ideas.md](docs/ideas.md) — the public plan and ideas. How to write in them:
  [Plan and ideas](#plan-and-ideas).
- [docs/research/](docs/research/take-report.md) — code, libraries and APIs of other projects that may be reused, with
  files and licenses. Check the license again at the source revision before copying.
- `PLAN.md` and `NOTES.md` (repo root, local only — excluded via `.git/info/exclude`) — personal backlog and working
  notes, if present. Never commit them: shared work is tracked in GitHub issues and pull requests.

## Architecture & Directory Map

- `desktop/src/pages/` — Top-level routes (`Home.tsx`, `SoundWavePage.tsx`, `Discover.tsx`, `Search.tsx`, `Library.tsx`, `OfflinePage.tsx`, `UserPage.tsx`, `ArtistPage.tsx`, `AlbumPage.tsx`, `TrackPage.tsx`, `Settings.tsx`).
- `desktop/src/components/` — the UI (`layout/`, `ui/`, `music/soundwave/`, `track/`, `playlist/`, `search/`, `user/`, `artist/`, `album/`).
- `desktop/src/lib/` — Audio bridge (`audio.ts`), disk/offline cache (`cache.ts`, `offline-index.ts`), streaming (`streaming.ts`), backgrounds (`wallpapers.ts`, `scene-looks.ts`), JSON backup (`backup.ts`), aura helpers (`aura.ts`, `color.ts`), React Query hooks (`hooks.ts`).
- `desktop/src/stores/` — Zustand stores (`auth.ts`, `player.ts`, `settings.ts`, `app-status.ts`).
- `desktop/src-tauri/src/` — Native Rust engine: `audio/` (`rodio`, Symphonia/Opus, 10-band EQ, ReplayGain, FFT), `track_cache/` (LRU + protected likes + HLS/progressive downloader), `voice/` (GigaAM through ONNX Runtime in a separate process: where the words of a text are sung), `network/` (image cache), `discord/` (rich presence), `app/` (diagnostics, native lifecycle) and `import/`.
- `.github/workflows/ci.yml` — pull-request/manual checks and desktop packaging tests. `.github/workflows/release.yml`, `.github/flatpak/` and `desktop/src-tauri/tauri.conf.json` own release packaging. A frontend bundle alone is not a desktop installer.

## Coding Conventions

- **Design system:** One canvas behind the whole window paints the light of a cover: the playing one, or the one whose page is open (`lib/scene.ts`, `lib/scene-gl.ts`, colours from `lib/cover-light.ts` as `--cover-ink`, `--cover-deep`, `--cover-light`, `--cover-glow`, `--cover-side`). No frames around page areas; the player is a floating glass panel. Main buttons are white; the accent colour is only for likes, progress, the current track and active icons. Text is not dimmer than `text-white/55`, labels are not in capitals. Support the `.no-glass` fallback and `prefers-reduced-motion`.
- **Vendored kit:** `desktop/src/ice/` is an unchanged copy of `led-ui`; never edit files there, wrap them in `components/ui/` (`IceIcon`, `Button`, `HoldButton`, `RollingNumber`, `useBurst`, `useHighlight`). Icons the kit lacks are added in `lib/ice-extra.ts` (`addIcons`). Update the copy from `desktop/` with `npx github:LazerProOk1/led-ui update`; the skill folders it also writes there stay out of the repository.
- **i18n:** Every user-visible string belongs in both `desktop/src/i18n/locales/en.json` and `ru.json`; never hardcode UI copy.
- **Formatting:** Biome enforces single quotes, trailing commas, semicolons, 2-space indent, and `lineWidth: 100` in `desktop/src/`.
- **Comments in English.** Code comments and doc-comments are English only. When you edit a file that still has
  Russian comments, translate the ones in the code you touch (or the whole file if it is small) as part of the same
  change. Do not translate user-visible strings — those live in the locale files. Docs under `docs/` may stay
  in Russian.
- **Auras & Wallpapers:** Star gating is gone — every artist/album page gets a deterministic aura from `aura.ts` (`auraFromHex`, `artistAuraForId`). Built-in backgrounds are shader functions in `scene-looks.ts`
  (`scene:<look>`), painted in the colours of the cover; old `preset:<file>` ids map to them in `wallpapers.ts`.

## Reuse Before You Write

Search first (`rg` in `desktop/src/lib`, `desktop/src/components/ui`, `desktop/src/components/settings`); a
second copy of an existing helper is the most common mistake here. Known building blocks:

- **UI kit** (`components/ui/`): `Button` (main, plain, quiet), `HoldButton` (hold to confirm), `PlayFab` (round
  play/pause), `CoverArt` (cover with its own light on hover), `RollingNumber`, `Segmented`, `LiquidSwitch`, `HorizontalScroll`
  (carousels), `VirtualList` / `VirtualGrid`, `Sheet` (every dialog), `Waiting` (loading and empty screens),
  `pop.css` + `useLeaving` (how pop-ups open and close), `PageLight` (cover light at the top of a page), `PageTitle`,
  `SearchField`, `LetterAvatar`, `CopyLinkButton`,
  `ShelfSkeleton`. Settings rows: `SettingsSection` / `SettingRow` (`components/settings/SettingsKit.tsx`).
- **Style classes** (`index.css`): `ui-primary`, `bar-control`, `ui-card`, `ui-float`,
  `app-surface`, `liquid-panel-heavy`. Three interface styles: `html.no-glass` (Plain), no class (Frosted),
  `html.liquid-glass`. Never animate `opacity` on a glass panel or its parent: Chromium drops the
  `backdrop-filter` until the animation ends. Write `-webkit-backdrop-filter` before `backdrop-filter`: the release
  build keeps only the last one, and with the prefixed one last there is no blur on Windows and Linux.
- **Data**: `api()` (`lib/api.ts`), React Query hooks in `lib/hooks.ts` (`useLikedTracks`, `useHistory`,
  `useMyPlaylists`…) and `lib/discover.ts`; dislikes in `lib/dislikes.ts`. A like is changed only with `setTrackLiked`
  (`lib/like-toggle.ts`), a follow or the like of a playlist with `setMark` (`lib/marks.ts`): they are kept on the device
  until the server takes them.
- **Covers**: `CoverArt` for a card, `Avatar` / `LetterAvatar` for a person; a missing picture is printed by `Sleeve`,
  never left as an empty box.
- **Playlist edits**: `stores/playlist-draft.ts` holds the draft, `lib/playlist-save.ts` writes it to SoundCloud at once.
- **Cover flights** (`lib/cover-flight.ts`): a clicked cover flies to the element with `data-cover-target` on the next page.
- **Helpers**: `openExternalUrl`, `reportProblem` (`lib/report.ts`), catalog helpers in
  `lib/discover-utils.ts` (`dedupeReleases`, `freshReleases`, `spreadShelf`, `realImage`), `trackAlbum`
  (`components/music/TrackTableRow.tsx`).

## Keeping Changes Lean

- Change only what the task needs; no drive-by refactors, no "while I'm here".
- No speculative options, wrappers or abstractions with one caller; delete code that a change made unused.
- Comments say *why*, never restate the code. No commented-out code, no TODO without an issue.
- A new pure function in `lib/` gets a small test in `lib/__tests__/`.

## Plan and ideas

Both files are public and in Russian. They tell what is not done yet, so anything finished is deleted, never ticked and kept.

- **The plan** is ordered by release, and every item has a place in it: a release, "Вне выпусков" or "Решает владелец". Work of more
  than a day that nobody has agreed on is an idea, not an item of the plan.
- **An item of the plan** is one `- [ ]` of two to four lines: what the listener gets in bold, what is wrong now or what to do, the file,
  the sample code with a link and its license if there is one, and the size: `Малый`, `Средний` or `Большой`.
- **An idea** has a number and the same fields as its neighbours: «Что даёт», «Где видел», «Как сделать здесь», «Образец», «Объём», «Риск».
  Add it to the table at the top too. One line is enough in "Небольшое". Numbers are never changed or given again, reports refer to them.
- **Done:** the pull request that finishes an item deletes it from both files, in the same commit as the line in the changelogs. An idea
  that is taken into a release stays in `ideas.md` with the release in the table until it ships.
- **Before adding,** search both files and "Не делаем", and check in the code that the app does not have it already. Extend the item that
  is there instead of writing a second one. Say what was not checked.
- Long findings go to `docs/research/`, copies of the same code to `docs/duplicates.md`; the plan only links to them. No private notes, no
  dates that were not agreed on. Update the date at the top.

## Branches

- `main` — what is released or ready to be. It only moves by merging `dev` (or an urgent fix) through a pull request.
- `dev` — everything finished since the last release. Pull requests target `dev`; CI runs on them and on every push.
- Work happens on `feat/<short-name>` or `fix/<short-name>`, branched from `dev` and deleted after the merge. Do not
  stack long-lived `integration/*` or `review/*` branches on top of each other: `dev` is the integration branch.
- Release: merge `dev` into `main` with a merge commit (never squash, or the next `dev` → `main` diff repeats old
  changes), tag `main`, then fast-forward `dev`.
- `gh-pages` is the website. It shares no files with the app; never merge it anywhere.
- GitHub protects both branches: changes come through a pull request with a green CI. `main` takes merge commits only.
  The owner may push to `dev` past this, which is meant only for the fast-forward after a release.
- Never force-push `main` or `dev`. An abandoned experiment becomes an `archive/<name>` tag before its branch is deleted.
- The app is GPL-3.0-or-later. Code under MIT, BSD, ISC, Apache-2.0, MPL-2.0 or GPL-3.0 may be reused: check the license
  at the source revision, keep its copyright notice and add the source to `NOTICE.md`. GPL-2.0-only code and code
  without a license may not: compare public behavior and implement independently. Do not copy art or branding.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`, a blank line, an
optional body, an optional footer.

- **type:** `feat` · `fix` · `perf` · `refactor` · `style` (formatting only) · `test` · `docs` · `build` ·
  `ci` · `chore` · `revert`.
- **scope** (optional, one word): `player`, `wave`, `library`, `search`, `settings`, `lyrics`, `offline`,
  `ui`, `i18n`, `cache`, `audio`, `tauri`, `deps`, `docs`, `ci`.
- **subject:** English, imperative, lowercase, no trailing period, ≤ 72 characters
  (`fix(library): use plural forms for track counts`, not `Fixed plurals.`).
- **body:** what changed and *why*; wrap at 100 columns. Skip it for trivial changes.
- **footer:** `BREAKING CHANGE: <what breaks>` for incompatible changes (persisted store schema, backend API,
  removed setting); `Co-Authored-By:` trailers go last.
- One logical change per commit; do not mix a refactor with a behaviour change.
- Use the authenticated contributor identity. Keep authorship intact when integrating others’ commits.
- **Releases** are an annotated tag `vX.Y.Z` whose message is the release intro in Markdown; create it with
  `git tag -a vX.Y.Z --cleanup=verbatim -F notes.md`, or git strips every `#` heading line.

## Definition of Done

1. `pnpm biome ci src/`, `pnpm build` and the unit tests pass (plus `cargo test` / `cargo clippy` for the Rust
   crate you touched, when the toolchain can build it).
2. Edited JSON (`locales/*.json`, `tauri.conf.json`, `biome.json`) parses, and both locales have the same keys.
3. UI changes were looked at in the running app, or the summary says they were not.
4. `CHANGELOG.md` and `CHANGELOG.ru.md` have a line for every user-visible change.
5. The summary lists anything that was not verified.

## Boundaries

### Always
- Meet the Definition of Done before reporting work as finished.
- When blocked (missing toolchain, failing check you did not cause, unclear requirement), stop and report it
  instead of working around it.

### Ask First
- Changing Tauri app identifier (`com.lazerprook1.soundcloudmod`), or breaking persisted `tauriStorage` store schemas without migration.
- Adding a new npm or Cargo dependency.
- Removing a user-facing feature, route or setting (even if it looks unused).

### Never
- Include AI assistant names or tool signatures in code comments or documentation.
  (A `Co-Authored-By:` trailer in commit messages and an attribution line in PR descriptions are allowed.)
- Add AI-generated UI screenshots or mockups pretending to show the running application to `docs/` or `README.md`.
- Bypass path-traversal guards in wallpaper/cache path resolvers or break atomic cache writes (`.tmp` + rename).
