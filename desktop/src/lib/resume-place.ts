/** Where the last song was left, to go on from there at the next start. */
export interface SongPlace {
  urn: string;
  at: number;
}

const KEY = 'sc-song-place';
/** So close to an edge the song begins anew. */
const EDGE_SECS = 10;

/** The second to go on from; 0 at the edges of a song. `duration` 0 = not known yet. */
export function placeWorthKeeping(at: number, duration: number): number {
  if (!Number.isFinite(at) || at < EDGE_SECS) return 0;
  if (duration > 0 && at > duration - EDGE_SECS) return 0;
  return Math.floor(at);
}

export function parsePlace(raw: string | null): SongPlace | null {
  try {
    const saved = JSON.parse(raw ?? '') as Partial<SongPlace> | null;
    if (typeof saved?.urn !== 'string' || typeof saved.at !== 'number') return null;
    return saved.at > 0 ? { urn: saved.urn, at: saved.at } : null;
  } catch {
    return null;
  }
}

/** Not in the player's own store: that one holds the whole queue, and would write it each time. */
export function savePlace(urn: string, at: number, duration: number): void {
  const kept = placeWorthKeeping(at, duration);
  try {
    if (kept) localStorage.setItem(KEY, JSON.stringify({ urn, at: kept }));
    else localStorage.removeItem(KEY);
  } catch {
    // No room: the song begins anew.
  }
}

export function loadPlace(): SongPlace | null {
  return parsePlace(globalThis.localStorage?.getItem(KEY) ?? null);
}
