/** Ticks further apart than this mean that the music stood still in between. */
const STILL_MS = 2_000;

/**
 * Counts how long each play really sounded: a skipped song is not a listened one. The id of a play
 * comes from the server later than its first second, so what was counted waits for it.
 */
export function createListenMeter(report: (id: string, listenedMs: number) => void) {
  let play: { id: Promise<string | null>; ms: number } | null = null;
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
      play = { id, ms: 0 };
      last = Number.NEGATIVE_INFINITY;
    },
    /** The music sounds at this moment. */
    tick(now: number) {
      const gap = now - last;
      last = now;
      if (play && gap > 0 && gap < STILL_MS) play.ms += gap;
    },
    flush,
  };
}
