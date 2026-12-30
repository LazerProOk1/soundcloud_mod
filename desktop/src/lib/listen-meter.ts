/** Ticks further apart than this mean that the music stood still in between. */
const STILL_MS = 2_000;

/** A play that is not reported yet. */
export interface OpenPlay {
  id: string;
  ms: number;
}

const KEY = 'sc-open-play';

/** The program can close at any second, and nothing is sent then: the next start reports the play. */
export function saveOpenPlay(play: OpenPlay | null): void {
  try {
    if (play) localStorage.setItem(KEY, JSON.stringify(play));
    else localStorage.removeItem(KEY);
  } catch {
    // No room: only this play is lost.
  }
}

export function loadOpenPlay(): OpenPlay | null {
  try {
    const { id, ms } = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<OpenPlay>;
    return typeof id === 'string' && typeof ms === 'number' && ms > 0 ? { id, ms } : null;
  } catch {
    return null;
  }
}

/**
 * Counts how long each play really sounded: a skipped song is not a listened one. The id of a play
 * comes from the server later than its first second, so what was counted waits for it.
 */
export function createListenMeter(report: (id: string, listenedMs: number) => void) {
  let play: { id: Promise<string | null>; known: string | null; ms: number } | null = null;
  let last = Number.NEGATIVE_INFINITY;

  const flush = () => {
    const done = play;
    play = null;
    if (!done || done.ms < 1) return;
    void done.id.then((id) => id && report(id, Math.round(done.ms))).catch(() => {});
  };

  return {
    /** The next play begins; the one before it is reported. */
    begin(id: Promise<string | null>) {
      flush();
      const next = { id, known: null as string | null, ms: 0 };
      id.then((known) => {
        next.known = known;
      }).catch(() => {});
      play = next;
      last = Number.NEGATIVE_INFINITY;
    },
    /** The music sounds at this moment. */
    tick(now: number) {
      const gap = now - last;
      last = now;
      if (play && gap > 0 && gap < STILL_MS) play.ms += gap;
    },
    /** The play so far. */
    now(): OpenPlay | null {
      return play?.known && play.ms >= 1 ? { id: play.known, ms: Math.round(play.ms) } : null;
    },
  };
}
