import type { Track } from '../stores/player';

/** An artist who is not to be played unasked. */
export interface BlockedArtist {
  /** Every name the server knows them by: `artist:<id>` and the SoundCloud account. */
  ids: string[];
  name: string;
  avatar?: string | null;
}

type Credited = Pick<Track, 'enrichment'> & { user?: { urn?: string | null } | null };

const artistId = (id: string) => `artist:${id}`;

export function idsOfArtist(id: string, accounts: Array<string | number>): string[] {
  return [artistId(id), ...accounts.map((account) => `soundcloud:users:${account}`)];
}

/** Where the artist's own page is. */
export function pageOfArtist(id: string): string {
  const [kind, own] = id.startsWith('artist:') ? ['artist', id.slice(7)] : ['user', id];
  return `/${kind}/${encodeURIComponent(own)}`;
}

/**
 * Who a track belongs to. A known artist comes before the account it stands on: other people's
 * songs are uploaded by all kinds of accounts.
 */
export function idsOfTrack(track: Credited): string[] {
  const artist = track.enrichment?.primary_artist;
  if (artist?.id) return idsOfArtist(artist.id, artist.sc_user_id ? [artist.sc_user_id] : []);
  return track.user?.urn ? [track.user.urn] : [];
}

export function isArtistBlocked(
  blocked: readonly BlockedArtist[],
  ids: readonly string[],
): boolean {
  return blocked.some((artist) => artist.ids.some((id) => ids.includes(id)));
}

export function isTrackBlocked(track: Credited, blocked: readonly BlockedArtist[]): boolean {
  return blocked.length > 0 && isArtistBlocked(blocked, idsOfTrack(track));
}

export function withoutArtist(
  blocked: readonly BlockedArtist[],
  ids: readonly string[],
): BlockedArtist[] {
  return blocked.filter((artist) => !artist.ids.some((id) => ids.includes(id)));
}

/** Entries of a backup file that can be trusted to have the right shape. */
export function readBlocked(raw: unknown): BlockedArtist[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: Partial<BlockedArtist> | null) => {
    if (typeof entry?.name !== 'string' || !Array.isArray(entry.ids)) return [];
    const ids = entry.ids.filter((id) => typeof id === 'string' && id.length > 0);
    const avatar = typeof entry.avatar === 'string' ? entry.avatar : null;
    return ids.length > 0 ? [{ ids, name: entry.name, avatar }] : [];
  });
}
