/** What became of a like in the window of soundcloud.com. */
export type LikeOutcome =
  | 'done'
  | 'already'
  | 'gone'
  | 'signedOut'
  | 'otherAccount'
  | 'check'
  | 'refused'
  | 'noButton'
  | 'noAnswer'
  | 'closed';

/** Why nothing more is sent until something changes. */
export type LikeStop = 'signedOut' | 'otherAccount' | 'check' | 'refused' | 'page' | 'offline';

/** A like, or a like taken back, that SoundCloud does not know of. */
export interface LikeChange {
  urn: string;
  address: string;
  liked: boolean;
}

interface Known {
  /** The likes as the app shows them, newest first. */
  likes: { urn: string; permalink_url?: string }[];
  /** Songs whose like was on SoundCloud at some time, or cannot get there. */
  reached: string[];
  takenBack: { urn: string; address?: string }[];
}

const isSong = (urn: string) => /^soundcloud:tracks:\d+$/.test(urn);

/**
 * What to send, the oldest first: SoundCloud shows likes in the order it got them. A like that was
 * there and is gone was taken back on the site, so it is not put there again.
 */
export function likesToSend({ likes, reached, takenBack }: Known): LikeChange[] {
  const there = new Set(reached);
  const changes = takenBack
    .filter((it) => there.has(it.urn))
    .map((it) => ({ urn: it.urn, address: it.address, liked: false }));
  const missing = likes.filter((song) => !there.has(song.urn)).reverse();
  return [
    ...changes,
    ...missing.map((song) => ({ urn: song.urn, address: song.permalink_url, liked: true })),
  ].filter((it): it is LikeChange => !!it.address && isSong(it.urn));
}

/** How many in a row mean that it is not about one song. */
const ENOUGH: Partial<Record<LikeOutcome, [number, LikeStop]>> = {
  signedOut: [1, 'signedOut'],
  otherAccount: [1, 'otherAccount'],
  check: [1, 'check'],
  refused: [2, 'refused'],
  noButton: [2, 'page'],
  noAnswer: [2, 'offline'],
  // Old likes have removed songs among them, but hardly so many side by side.
  gone: [5, 'page'],
};

export function stopAfter(outcomes: LikeOutcome[]): LikeStop | null {
  const last = outcomes[outcomes.length - 1];
  const enough = last && ENOUGH[last];
  if (!enough) return null;
  const [times, stop] = enough;
  const row = outcomes.slice(-times);
  return row.length === times && row.every((it) => it === last) ? stop : null;
}
