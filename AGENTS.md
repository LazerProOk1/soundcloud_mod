# SoundCloud Mod (`LazerProOk1/soundcloud_mod`)

Desktop SoundCloud client in `desktop/`: **Tauri 2**, **React 19 + TypeScript + Tailwind CSS 4** and a **Rust** audio/cache
engine. It talks to an external API (`API_BASE` / `STREAMING_BASE` in `desktop/src/lib/constants.ts`); no server code lives here.

## Rules of each folder

They stand next to the code. Some tools load them by themselves, a shell does not: read the file before the first change there.

| You change | Read first |
| --- | --- |
| `desktop/src/`: the window | [desktop/src/AGENTS.md](desktop/src/AGENTS.md): design system, texts, what to reuse |
| `desktop/src-tauri/`: sound, files on the disk, network, tray | [desktop/src-tauri/AGENTS.md](desktop/src-tauri/AGENTS.md): modules and checks |
| `docs/`, README, changelogs, the plan, a release | [docs/AGENTS.md](docs/AGENTS.md): what each document is for and how to write it |
| The player: queue, transitions, preloading, the wave, sleep timer | also [docs/core.md](docs/core.md): where it goes in 3.0 |

Search in the folder you work on. The whole repository also has `docs/research/`, `docs/licenses.md` and lock files, which are
long and answer nothing about the code.

## Commands

```bash
# Window (from desktop/)
pnpm install --frozen-lockfile
pnpm biome ci src/                                                   # Lint and format
pnpm build                                                           # tsc --noEmit + Vite bundle
node --experimental-strip-types --test src/lib/__tests__/*.test.ts   # Includes sealed player regressions (Node 22.15+)
pnpm tauri dev                                                       # Full desktop hot-reload
pnpm tauri build --no-bundle                                         # Release-mode executable; no signed updater artifacts

# Native side (from desktop/src-tauri/)
# macOS: brew install opus, then LIBOPUS_LIB_DIR="$(brew --prefix opus)/lib" LIBOPUS_STATIC=1 LIBOPUS_NO_PKG=1
cargo test --lib
cargo clippy --all-targets
```

- **The UI only runs inside Tauri.** `http://localhost:1420` in a normal browser gives a black screen (`invoke` is undefined).
  To drive the real window, start `tauri dev` with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`
  (Windows) and attach over CDP.
- **In a git worktree** whose `node_modules` is a symlink, `pnpm <script>` tries to reinstall and aborts. Call binaries directly
  (`node_modules/.bin/biome`, `tsc`, `vite`) or override `beforeDevCommand` with
  `--config '{"build":{"beforeDevCommand":"node node_modules/vite/bin/vite.js"}}'`.
- The first `tauri dev` build takes tens of minutes: run it in the background. A change under `src-tauri/` restarts the app, one
  in a locale JSON reloads the page, and both stop the music: batch such edits when someone is listening.

`.github/workflows/ci.yml` checks pull requests and packages test builds. `release.yml`, `.github/flatpak/` and
`desktop/src-tauri/tauri.conf.json` own the release. A frontend bundle alone is not a desktop installer.

## Keep changes lean

- Change only what the task needs; no drive-by refactors, no "while I'm here".
- No speculative options, wrappers or abstractions with one caller; delete code that a change made unused.
- Code comments are in English and say *why*, never restate the code. No commented-out code, no TODO without an issue. In a file
  that still has Russian comments, translate those in the code you touch, or the whole file if it is small. Strings for the user
  live in the locale files and are not translated this way.
- `PLAN.md` and `NOTES.md` in the root are private notes, if present: never commit them. Shared work is tracked in GitHub issues
  and pull requests.

## Branches

- `main` is what is released or ready to be. It only moves by merging `dev` (or an urgent fix) through a pull request, with a
  merge commit.
- `dev` is everything finished since the last release. Pull requests target `dev`; CI runs on them and on every push.
- GitHub protects both: changes come through a pull request with a green CI. The owner may push to `dev` past this, which is meant
  for two things only: the fast-forward after a release, and documents (`*.md` and the files in `docs/`) that the owner has asked
  for. Those go there directly, without a branch. Never force-push `main` or `dev`.
- Everything else goes through a pull request and is merged when its checks are green, however small it is: code, tests, texts of
  the app, scripts, dependencies, the CI. So do all changes of other contributors. Such work happens on `feat/<short-name>` or
  `fix/<short-name>`, branched from `dev` and deleted after the merge. No long-lived `integration/*` or `review/*` branches on
  top of each other.
- An abandoned experiment becomes an `archive/<name>` tag before its branch is deleted. `gh-pages` is the website: it shares no
  files with the app, never merge it anywhere.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`, a blank line, an optional body, an
optional footer.

- **type:** `feat` · `fix` · `perf` · `refactor` · `style` (formatting only) · `test` · `docs` · `build` · `ci` · `chore` ·
  `revert`.
- **scope** (optional, one word): `player`, `wave`, `library`, `search`, `settings`, `lyrics`, `offline`, `ui`, `i18n`, `cache`,
  `audio`, `tauri`, `deps`, `docs`, `ci`.
- **subject:** English, imperative, lowercase, no trailing period, ≤ 72 characters (`fix(library): use plural forms for track
  counts`).
- **body:** what changed and *why*, wrapped at 100 columns. Skip it for trivial changes.
- **footer:** `BREAKING CHANGE: <what breaks>` for incompatible changes (persisted store schema, backend API, removed setting);
  `Co-Authored-By:` trailers go last.
- One logical change per commit; do not mix a refactor with a behaviour change. Use the authenticated contributor identity and
  keep authorship intact when integrating others' commits.

## Definition of done

Meet it before you report work as finished.

1. `pnpm biome ci src/`, `pnpm build` and the unit tests pass, plus `cargo test` / `cargo clippy` for the Rust crate you touched,
   when the toolchain can build it.
2. Edited JSON (`locales/*.json`, `tauri.conf.json`, `biome.json`) parses, and both locales have the same keys.
3. UI changes were looked at in the running app, or the summary says they were not.
4. `CHANGELOG.md` and `CHANGELOG.ru.md` have a line for every user-visible change.
5. The summary lists anything that was not verified.

When blocked (missing toolchain, failing check you did not cause, unclear requirement), stop and report it instead of working
around it.

## Boundaries

**Ask first**

- Changing the Tauri app identifier (`com.lazerprook1.soundcloudmod`), or breaking persisted `tauriStorage` store schemas without
  migration.
- Adding an npm or Cargo dependency. Afterwards run `node scripts/licenses.mjs`.
- Removing a user-facing feature, route or setting, even if it looks unused.

**Never**

- Include AI assistant names or tool signatures in code comments or documentation. (A `Co-Authored-By:` trailer in commit messages
  and an attribution line in PR descriptions are allowed.)
- Add AI-generated UI screenshots or mockups pretending to show the running application to `docs/` or `README.md`.
- Bypass path-traversal guards in wallpaper/cache path resolvers or break atomic cache writes (`.tmp` + rename).
- Copy art or branding, GPL-2.0-only code or code without a license: compare public behavior and implement independently. The app is
  GPL-3.0-or-later, so code under MIT, BSD, ISC, Apache-2.0, MPL-2.0 or GPL-3.0 may be reused: check the license at the source
  revision, keep its copyright notice and add the source to `NOTICE.md`.
