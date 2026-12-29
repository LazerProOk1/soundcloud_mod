/**
 * Keeps to a server that takes only `most` requests in `perMs`. Every request asks how long to
 * wait, and is noted once it is sent.
 */
export function createPace(most: number, perMs: number) {
  const sent: number[] = [];
  return {
    /** Milliseconds till the next request may go; `spare` places are left to more urgent ones. */
    wait(now: number, spare = 0): number {
      while (sent.length > 0 && sent[0] <= now - perMs) sent.shift();
      const over = sent.length - (most - spare);
      return over < 0 ? 0 : sent[over] + perMs - now;
    },
    note(now: number) {
      sent.push(now);
    },
  };
}
