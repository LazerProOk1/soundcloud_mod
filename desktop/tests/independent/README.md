# Player regression checks

The reference is the listener's action and its observable outcome, not the current
algorithm. For example, removing future songs must not depend on whether shuffle
is still on. Use synthetic tracks, the real Zustand store and subscriptions, a
memory-only storage adapter, and Node's mock clock. No live SoundCloud account,
API, playback device, real clock wait or test runner dependency is needed.

From `desktop/`, with Node 22.15+ (22.x/24.x) and the project's dependencies installed:

```sh
node --experimental-strip-types --test src/lib/__tests__/*.test.ts
node --experimental-strip-types --test tests/independent/known-regressions.test.ts
```

The first command includes six ordinary queue checks: Play next order; dragging
Up Next; duplicate-preserving shuffle; removing a song across shuffle; clearing
future tracks while preserving history; and a stale click after removal.

The second suite is explicit, not skipped. At baseline `2ce6f9a`, each of its
four tests **fails** for a demonstrated reason:

| User action / data | Expected | Observed on baseline |
| --- | --- | --- |
| Previous with no playing track and no queued songs | Remain stopped | Store sets playing to true without a track |
| Clear Up Next in shuffle, then turn shuffle off; a second copy of the active song was queued | No future occurrences remain | Removed duplicate reappears |
| View the last 30 days with an imported play dated tomorrow | Count only the two events inside the interval | Future event changes total plays from 2 to 3 |
| Enable Sleep after this track, advance to the next song | Pause once and disarm the timer | Synchronous subscriber re-entry throws RangeError: Maximum call stack size exceeded |

After fixing a defect, run its unchanged test against both the base and the fix.
Promote passing cases into the ordinary suite. A requirement change should explain
why the user-visible contract changed; never loosen assertions, add skips, swallow
errors, or re-record a broken result merely to make CI green. These store-level
checks do not validate native audio, hardware media keys or the full WebView.
