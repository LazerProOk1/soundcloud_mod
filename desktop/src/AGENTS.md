# The window (React, TypeScript)

What holds everywhere, from commands to commits, is in the [root rules](../../AGENTS.md).

## Where things are

- `pages/`: routes. `components/`: the UI (`layout/`, `ui/`, `music/soundwave/`, `track/`, `playlist/`, `search/`, `user/`,
  `artist/`, `album/`, `settings/`). `stores/`: Zustand (`auth`, `player`, `settings`, `app-status`…).
- `lib/`: audio bridge (`audio.ts`), disk and offline cache (`cache.ts`, `offline-index.ts`), streaming (`streaming.ts`),
  backgrounds (`wallpapers.ts`, `scene-looks.ts`), JSON backup (`backup.ts`), auras (`aura.ts`, `color.ts`), React Query hooks
  (`hooks.ts`).
- `lib/audio.ts`, `lib/hooks.ts`, `index.css` and `layout/NowPlayingBar.tsx` are over a thousand lines: find the function
  first, then read only that part.
- `lib/audio.ts` and `stores/player.ts` move to Rust in 3.0. Do not tidy them up; before adding a decision of the player there,
  read [docs/core.md](../../docs/core.md).
- Before touching likes, dislikes, playlists or the matching of titles, look into
  [docs/duplicates.md](../../docs/duplicates.md): what is written twice and what goes wrong.

## Design system

- One canvas behind the whole window paints the light of a cover: the playing one, or the one whose page is open
  (`lib/scene.ts`, `lib/scene-gl.ts`, colours from `lib/cover-light.ts` as `--cover-ink`, `--cover-deep`, `--cover-light`,
  `--cover-glow`, `--cover-side`).
- No frames around page areas; the player is a floating glass panel. Main buttons are white; the accent colour is only for
  likes, progress, the current track and active icons. Text is not dimmer than `text-white/55`, labels are not in capitals.
- Support the `.no-glass` fallback and `prefers-reduced-motion`. Everything that can be clicked works from the keyboard too.
- Three interface styles: `html.no-glass` (Plain), no class (Frosted), `html.liquid-glass`. Never animate `opacity` on a glass
  panel or its parent: Chromium drops the `backdrop-filter` until the animation ends. Write `-webkit-backdrop-filter` before
  `backdrop-filter`: the release build keeps only the last one, and with the prefixed one last there is no blur on Windows and
  Linux.
- Every artist and album page gets a deterministic aura from `aura.ts` (`auraFromHex`, `artistAuraForId`), without stars.
  Built-in backgrounds are shader functions in `scene-looks.ts` (`scene:<look>`), painted in the colours of the cover; old
  `preset:<file>` ids map to them in `wallpapers.ts`.
- `ice/` is an unchanged copy of `led-ui`; never edit files there, wrap them in `components/ui/` (`IceIcon`, `Button`,
  `HoldButton`, `RollingNumber`, `useBurst`, `useHighlight`). Icons the kit lacks are added in `lib/ice-extra.ts` (`addIcons`).
  Update the copy from `desktop/` with `npx github:LazerProOk1/led-ui update`; the skill folders it also writes there stay out
  of the repository.

## What must stay true

- Likes and dislikes belong to an account: after a switch nothing of the previous one is shown, without a restart.
- A request cancelled by leaving a page is no sign that the server is down.
- The start of the wave ends in music, a cancel or a visible timeout. A source that returns nothing does not take away the
  songs of another one.
- A backup never holds anything of the sign-in, and an own equalizer preset travels with the choice of it. Settings and
  profiles of older versions survive an update.

## Text and format

- Every string a user sees belongs in both `i18n/locales/en.json` and `ru.json`, with the same keys; never hardcode UI copy.
- Biome: single quotes, trailing commas, semicolons, 2-space indent, `lineWidth: 100`.
- A new pure function in `lib/` gets a small test in `lib/__tests__/`. The suites and their fixtures:
  [desktop/tests/README.md](../tests/README.md).

## Reuse before you write

Search first in `lib/`, `components/ui/`, `components/settings/`: a second copy of an existing helper is the most common
mistake here.

- **UI kit** (`components/ui/`): `Button` (main, plain, quiet), `HoldButton` (hold to confirm), `PlayFab` (round play/pause),
  `CoverArt` (cover with its own light on hover), `RollingNumber`, `Segmented`, `LiquidSwitch`, `HorizontalScroll` (carousels),
  `VirtualList` / `VirtualGrid`, `Sheet` (every dialog), `Waiting` (loading and empty screens), `pop.css` + `useLeaving` (how
  pop-ups open and close), `PageLight` (cover light at the top of a page), `PageTitle`, `SearchField`, `LetterAvatar`,
  `CopyLinkButton`, `ShelfSkeleton`. Settings rows: `SettingsSection` / `SettingRow` (`components/settings/SettingsKit.tsx`).
- **Style classes** (`index.css`): `ui-primary`, `bar-control`, `ui-card`, `ui-float`, `app-surface`, `liquid-panel-heavy`.
- **Data**: `api()` (`lib/api.ts`), React Query hooks in `lib/hooks.ts` (`useLikedTracks`, `useHistory`, `useMyPlaylists`…) and
  `lib/discover.ts`; dislikes in `lib/dislikes.ts`. A like is changed only with `setTrackLiked` (`lib/like-toggle.ts`), a
  follow or the like of a playlist with `setMark` (`lib/marks.ts`): they are kept on the device until the server takes them.
- **Covers**: `CoverArt` for a card, `Avatar` / `LetterAvatar` for a person; a missing picture is printed by `Sleeve`, never
  left as an empty box. A clicked cover flies to the element with `data-cover-target` on the next page
  (`lib/cover-flight.ts`).
- **Playlist edits**: `stores/playlist-draft.ts` holds the draft, `lib/playlist-save.ts` writes it to SoundCloud at once.
- **Helpers**: `openExternalUrl`, `reportProblem` (`lib/report.ts`), catalog helpers in `lib/discover-utils.ts`
  (`dedupeReleases`, `freshReleases`, `spreadShelf`, `realImage`), `trackAlbum` (`components/music/TrackTableRow.tsx`).
