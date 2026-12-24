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

/** The server has too many requests and turned this one away: worth asking again. */
export const isBusy = (error: unknown): boolean =>
  (error as { status?: number } | null)?.status === 503;

/**
 * Repeats for what is the listener's own (likes, playlists, history): no page can do without it, so a
 * busy server is asked until it answers, with the pauses of `busyDelay`.
 */
export const untilFree = (failures: number, error: unknown): boolean =>
  isBusy(error) || failures < 1;

/**
 * How long to wait after a refusal. The server itself asks for three seconds (`Retry-After`); pauses of
 * half a minute missed the short moments when it is free, and the lists stayed away for minutes.
 */
export const busyDelay = (failures: number, longestMs = 10_000): number =>
  Math.min(1_000 * 2 ** failures, longestMs);

/**
 * The longest pause while somebody looks at the screen and waits: a busy server has free moments of a
 * few seconds, and a sign-in must not sleep through them.
 */
export const WATCHED_PAUSE_MS = 4_000;

/** The same for a request outside React Query, for as long as somebody needs the answer. */
export async function untilAnswered<T>(
  ask: () => Promise<T>,
  needed: () => boolean,
  longestMs?: number,
): Promise<T> {
  for (let failures = 0; ; failures++) {
    try {
      return await ask();
    } catch (error) {
      if (!isBusy(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, busyDelay(failures, longestMs)));
      if (!needed()) throw error;
    }
  }
}

/**
 * Whether a later write to the same address makes this one pointless. A like that waits for its
 * repeat must not arrive after the listener has taken it back.
 */
export function yieldsToLater(method: string, path: string): boolean {
  return method !== 'POST' || SWITCHES.test(path);
}
