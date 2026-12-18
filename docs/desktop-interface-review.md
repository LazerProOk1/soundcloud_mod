# Desktop interface: design review and coverage

This is the Tauri client at main `917ffd6`, not the download website. Product frame: a music desk, not a set of promotional cards. Keep the existing Manrope, orange waveform signal and artwork from the product banner. Warm color means playback intent or artwork; fixed window furniture is neutral. Avoid an idle blur field, a pile of cards or duplicate transports. One strong music surface per page.

## First two journeys

- **Home / Wave:** The button states what the launch will do. In-progress requests offer cancel; empty results offer Find music as the main action plus filter/refresh without promising a playable queue. A music sleeve holds a real track title and artist, with the actual preview or active queue. Existing playback elsewhere remains in the dock; the Wave does not pose as that track. A pending action expires instead of beginning at an unrelated time; pause always wins over a retune.
- **Search:** A visible heading and one field for queries and supported links. History and categories stay in place with input focus. First results, empty results, lookup failure and a failed link are distinguishable; retry keeps the query. A browsing task does not stop or reset what is playing.

## Route and state ledger

| Surface | Owned by | Required walkthrough / risk |
| --- | --- | --- |
| `/home` and redirect `/soundwave` | Studio | Fresh account/no tracks, fetching, ready preview, active wave, paused/retune, empty/retry, pending/cancel/timeout, a track playing outside the wave, click and Enter, focus order. |
| `/search` | Studio | Idle/history; type/copy/paste known link; matched tracks/playlists/users; no results; failure and retry; delayed and paged results. |
| `/discover` | Studio | Shelves, genre/chart jump, browse filters; no fake highlights, lazy/empty/entity-link failure. |
| `/track/:urn` | Studio | Art and missing art; single action opens/queues; description/comments/related; audio disabled state; terminal failure and retry. |
| `/artist/:id`, `/album/:id`, `/user/:urn` | Studio | Primary content above secondary tabs; follow/album/artist link; missing art and metadata; result, loading, terminal failure with recovery. |
| `/import/:id` | Studio presentation | Pending, running, review, item failure, completed, not found. No modification of importer I/O. |
| `/liked`, `/history`, `/library`, `/offline`, `/playlist/:urn` | Library lane | Real queues, missing art, empty list, liked/recent states, complete playlist/read-only write limitation, offline with and without cached tracks. |
| `/settings` | Settings lane | Search in RU and EN (Ctrl/Cmd+F), grouped controls, all submenu targets, local storage/data risks and destructive prompts. |
| `/`, unknown route, unauthenticated, QR, re-auth, offline shell, startup failure | Shared | Terminal state rather than permanent spinner; main navigation retains a route out; unauth screen grants no access; never infer Wi-Fi/server or session state from typography. |
| Player dock, right Now Playing, Mini, tray | Studio | Only one primary transport per context. Labels, disabled states, slider keyboard access, focus and app-width stability. Check 300×58 Mini and native window control in Mac compatibility separately. |
| Queue, fullscreen player, lyrics/comments, manual match, import file | Studio | Keyboard focus within blocking surfaces, Escape returns focus, individual controls, progress/tracks updates without losing scroll or playback. |
| Ctrl/Cmd+K; keybinding help; EQ/speed/pitch/sleep/output; contextual actions; Wave tuning; Import; updates | Shared | Popup position and dismissal, names and pressed states, no focus under overlay; cancellable while playing, no invisible control loss at 800×470. |
| First-run, offline or server failure; EN/RU; layouts and visual prefs | All | Desktop 800×470, 1200×800 and widescreen; tabs/focus and reduced motion; plain vs custom art/theme. Browser less than 800 px is not a native acceptance target. |

## Things inherited deliberately

- The compact rail idea came from the older macOS branches. On a synthetic 800×470 desktop the new main area measures 737px instead of 496px on main. The compact toggle works with keyboard, and does not change the wide-window choice.
- Album tracks and artist tabs take priority over cast or secondary recommendations. Profile, artist and album have the same horizontal artwork/title hierarchy at the desktop minimum.
- Temporary Now Playing details are explicit, not automatically opened on first playback. Queue, lyrics and fullscreen have bounded keyboard focus and restore it on Escape. Desktop minimum screenshots must still show all the playback controls.
- `desktop/tests/interface/check-studio-shell.py` exercises the compact rail, named controls, dialogs and failure recovery on a built frontend. The baseline Wave gestures and retuning assertions are retained at `desktop/tests/soundwave/`.

## Evidence bar

Use built source and same synthetic data for before/after. Screen content should match the route and scenario even without artwork. Read user journeys in the order people encounter them; compare actual interactions, not only CSS or total pages. Do not equate Chromium with WebView2/WKWebView, or a startup smoke with a working online library. Store/account IO and the download site are outside this design branch.
