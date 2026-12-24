/** How long to wait before every repeat, when the server does not say it. */
const PAUSES_MS = [1_500, 4_000];
/** Nobody waits for the history, and a song that is lost there is lost for good. */
const HISTORY_PAUSES_MS = [...PAUSES_MS, 15_000, 45_000, 90_000];
const LONGEST_MS = 10_000;

/** Posts that switch something on: the same state, however many times they arrive. */
const SWITCHES = /^\/(likes|dislikes)\//;
/** Posts that add a line to the history of listening: a second one does no harm. */
const NOTES = /^\/(history|events|recommendations)(\/|$)/;
/** Many songs in one request: a part of longer loads, which should not begin again because of it. */
const SONGS = /^\/tracks\?ids=/;

/**
 * The server turns requests away for a second or two ("api_overloaded, retry shortly"). Returns how
 * long to wait before the same write is sent again, or null when it must not be: a comment or a
 * playlist could appear twice. Other reads are repeated by React Query.
 */
export function busyPause(
  method: string,
  path: string,
  answer: { status: number; body: string; retryAfter: string | null },
  repeats: number,
): number | null {
  if (answer.status !== 503 || !answer.body.includes('api_overloaded')) return null;
  if (method === 'GET' && !SONGS.test(path)) return null;
  if (method === 'POST' && !SWITCHES.test(path) && !NOTES.test(path)) return null;
  const pauses = method === 'POST' && path.startsWith('/history') ? HISTORY_PAUSES_MS : PAUSES_MS;
  if (repeats >= pauses.length) return null;
  const told = Number(answer.retryAfter) * 1000;
  const pause = told > 0 ? told : pauses[repeats];
  return told > LONGEST_MS ? null : pause;
}

/**
 * Whether a later write to the same address makes this one pointless. A like that waits for its
 * repeat must not arrive after the listener has taken it back.
 */
export function yieldsToLater(method: string, path: string): boolean {
  return method !== 'POST' || SWITCHES.test(path);
}
