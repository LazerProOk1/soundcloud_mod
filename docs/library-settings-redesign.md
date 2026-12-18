# Collection and settings redesign

Scope: settings (including account, backup and about), library, likes, dislikes, history, offline, playlists and import details. The shared app shell, login, audio, server writers and website are outside this lane. Treat all pictures from the browser exercise as actual app routes with **synthetic content**, not a logged-in native app.

Preserve the device's appearance preferences. The covers lead the visual hierarchy; the selected accent supplies focus and action cues rather than a new decorative gradient. Library destinations remain visible above long collections. Lists show search without asking for another click and keep the tracks that did load. A partially loaded playlist is read-only and shows its count. Adding tracks through the ordinary picker is a separate data-integrity change; a display gate alone does not make that writer safe.

## Reproduce

From `desktop/`, run `pnpm build`, then from the repository root:

```bash
CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/library-redesign/check.py desktop/dist
CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/library-redesign/check.py desktop/dist --screenshots /tmp/soundcloud-library-captures
```

The check drives the production React bundle at 800–1440 px, in English and Russian, with reduced
motion and a synthetic Tauri boundary. Keep this matrix when integrating with a new shell:

| Surface | Observable check |
| --- | --- |
| Library | Items from other sources remain visible when one source fails. Retry recovers the missing group. Favorite tracks, history, dislikes and offline stay reachable above a full collection. |
| Likes / playlist / import | Search and Escape update the live table. An incomplete playlist shows its partial count and hides destructive editing. A complete playlist provides a focusable reorder handle. A narrow table does not reserve a blank album column. Play, like and removal have named keyboard controls; focus reveals hidden actions. Import detail and missing import both render. |
| History | First track is visible before scroll. Totals open on demand and fetch at most the latest 200 entries. Confirmed server failure leaves history visible; cancelled deletion makes no request and restores focus. |
| Offline / dislikes | Empty cases are explicit. Choosing an empty cache tab does not get overridden by a later likes response. |
| Settings | Ctrl+F and Escape work in Russian. The selected accent carries through to the library. Verified profile is visible; backup JSON excludes session data and rejects malformed files. About describes retry policy without asserting that idle servers are reachable. |

A live SoundCloud login, real WebView2/WKWebView layout, keyboard sorting on the native build and
actual playlist mutations remain separate release checks.
