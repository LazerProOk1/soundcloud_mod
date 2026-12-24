import type { Track } from '../stores/player';

export interface ListArtist {
  /** Lower-case name: re-uploads by different accounts count for the same artist. */
  key: string;
  name: string;
  count: number;
  picture: string | null;
}

/**
 * Who a list is mostly made of. Artists with a single track are left out: nothing to filter by.
 * `nameOf` tells the artist shown for a track.
 */
export function listArtists(
  tracks: Track[],
  nameOf: (track: Track) => string,
  most = 14,
): ListArtist[] {
  const found = new Map<string, ListArtist>();
  for (const track of tracks) {
    const name = nameOf(track).trim();
    const key = name.toLowerCase();
    if (!key) continue;
    const artist = found.get(key);
    if (artist) {
      artist.count++;
      continue;
    }
    // The uploader's own face only when the uploader is the artist; the first cover otherwise.
    const own = track.user?.username?.trim().toLowerCase() === key ? track.user.avatar_url : null;
    found.set(key, { key, name, count: 1, picture: own || track.artwork_url || null });
  }
  return [...found.values()]
    .filter((artist) => artist.count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, most);
}
