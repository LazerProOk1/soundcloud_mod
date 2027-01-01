import { useAuthStore } from '../stores/auth';
import { api } from './api';
import { isListPartial, type ListSync } from './list-sync';
import { getSessionId, getSessionRevision } from './live-session';
import { isPlaylistUrn, mergeOrder } from './playlist-list';
import { readSitePlaylist } from './site-lists';

const PAGE_SIZE = 200;
const MAX_PAGES = 50;
export const PLAYLIST_LIMIT = 500;

type Failure = 'unverified' | 'capacity';

export class PlaylistAppendError extends Error {
  constructor(public readonly reason: Failure) {
    super(reason === 'capacity' ? 'Playlist is full' : 'Could not verify the complete playlist');
    this.name = 'PlaylistAppendError';
  }
}

interface Session {
  ownerUrn: string;
  revision: number;
}

interface PlaylistStamp {
  urn: string;
  user: { urn: string };
  track_count: number;
  last_modified: string;
}

interface TrackPage {
  collection: { urn: string }[];
  page: number;
  has_more: boolean;
  sync?: ListSync | null;
}

// One replacement per playlist in this process; never replay an uncertain write.
const writing = new Set<string>();

function requireSession(expected?: Session): Session {
  const { user, sessionId } = useAuthStore.getState();
  const revision = getSessionRevision();
  if (
    !sessionId ||
    sessionId !== getSessionId() ||
    !user?.urn ||
    (expected && (expected.ownerUrn !== user.urn || expected.revision !== revision))
  ) {
    throw new PlaylistAppendError('unverified');
  }
  return { ownerUrn: user.urn, revision };
}

function isTrackUrn(urn: unknown): urn is string {
  return typeof urn === 'string' && /^soundcloud:tracks:\d+$/.test(urn);
}

async function read<T>(path: string, session: Session): Promise<T> {
  requireSession(session);
  try {
    const data = await api<T>(path, { silent: true, headers: { 'Cache-Control': 'no-cache' } });
    requireSession(session);
    return data;
  } catch {
    // Surface a known not-written outcome for any failure before PUT.
    throw new PlaylistAppendError('unverified');
  }
}

const pathOf = (playlistUrn: string) => `/playlists/${encodeURIComponent(playlistUrn)}`;

async function readStamp(urn: string, session: Session): Promise<PlaylistStamp> {
  const stamp = await read<PlaylistStamp | null>(pathOf(urn), session);
  if (
    stamp?.urn !== urn ||
    stamp.user?.urn !== session.ownerUrn ||
    !Number.isSafeInteger(stamp.track_count) ||
    stamp.track_count < 0 ||
    typeof stamp.last_modified !== 'string' ||
    !stamp.last_modified.trim()
  ) {
    throw new PlaylistAppendError('unverified');
  }
  return stamp;
}

/**
 * The songs of a playlist that the server has not read yet, from SoundCloud itself. There must be as
 * many as the owner has, since SoundCloud does not show a private song to others, and every song
 * that the server does know of: it may have a change that SoundCloud has not got yet.
 */
async function readPastServer(
  playlistUrn: string,
  { sync, collection }: TrackPage,
  count: number,
  session: Session,
): Promise<string[]> {
  const urns = sync?.pendingOperations
    ? null
    : await readSitePlaylist(playlistUrn).catch(() => null);
  requireSession(session);
  const there = new Set(urns);
  if (
    urns?.length !== count ||
    !urns.every(isTrackUrn) ||
    !collection.every(({ urn }) => there.has(urn))
  ) {
    throw new PlaylistAppendError('unverified');
  }
  return urns;
}

async function readAllTracks(
  playlistUrn: string,
  count: number,
  session: Session,
): Promise<string[]> {
  const urns: string[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    // Include unavailable entries: writing only playable rows would implicitly remove the rest.
    const result = await read<TrackPage | null>(
      `${pathOf(playlistUrn)}/tracks?limit=${PAGE_SIZE}&page=${page}&access=playable,preview,blocked`,
      session,
    );
    if (
      result?.page !== page ||
      typeof result.has_more !== 'boolean' ||
      !Array.isArray(result.collection) ||
      result.collection.some((track) => !isTrackUrn(track?.urn))
    ) {
      throw new PlaylistAppendError('unverified');
    }
    if (isListPartial(result.sync)) return readPastServer(playlistUrn, result, count, session);

    urns.push(...result.collection.map((track) => track.urn));
    if (!result.has_more && urns.length === count) return urns;
    if (!result.has_more || urns.length >= count || result.collection.length === 0) break;
  }
  throw new PlaylistAppendError('unverified');
}

/** Every track of an own playlist; throws while neither the server nor SoundCloud names them all. */
export async function readOwnedTracks(playlistUrn: string): Promise<string[]> {
  const session = requireSession();
  const { track_count } = await readStamp(playlistUrn, session);
  return readAllTracks(playlistUrn, track_count, session);
}

/**
 * Replaces the tracks of an own playlist with what `next` makes of its complete current list
 * (null leaves it alone). SoundCloud drops every track that the request does not name, so nothing
 * is written unless the whole list was read and did not change meanwhile.
 */
async function rewrite(
  playlistUrn: string,
  next: (existing: string[]) => string[] | null,
  stillWanted = () => true,
): Promise<boolean> {
  if (!isPlaylistUrn(playlistUrn) || writing.has(playlistUrn)) {
    throw new PlaylistAppendError('unverified');
  }
  const session = requireSession();
  writing.add(playlistUrn);
  try {
    const first = await readStamp(playlistUrn, session);
    const existing = await readAllTracks(playlistUrn, first.track_count, session);
    const tracks = next(existing);
    if (!tracks) return false;
    if (tracks.length > Math.max(PLAYLIST_LIMIT, existing.length)) {
      throw new PlaylistAppendError('capacity');
    }

    const latest = await readStamp(playlistUrn, session);
    if (latest.track_count !== first.track_count || latest.last_modified !== first.last_modified) {
      throw new PlaylistAppendError('unverified');
    }
    requireSession(session);
    if (!stillWanted()) throw new PlaylistAppendError('unverified');
    // This check reduces races, not atomicity: this request is not a conditional update.
    await api(pathOf(playlistUrn), {
      method: 'PUT',
      silent: true,
      body: JSON.stringify({ playlist: { tracks: tracks.map((urn) => ({ urn })) } }),
    });
    try {
      requireSession(session);
    } catch {
      throw new Error('Playlist update could not be confirmed after an account change');
    }
    return true;
  } finally {
    writing.delete(playlistUrn);
  }
}

/** `stillWanted` is asked right before the write: reading a long playlist takes a while. */
export async function appendToOwnedPlaylist(
  playlistUrn: string,
  additions: readonly string[],
  stillWanted?: () => boolean,
): Promise<'added' | 'already-added'> {
  if (additions.length === 0 || !additions.every(isTrackUrn)) {
    throw new PlaylistAppendError('unverified');
  }
  const withAdditions = (existing: string[]) => {
    // Keep existing order (including any intentional duplicates); only dedupe additions.
    const present = new Set(existing);
    const missing = [...new Set(additions)].filter((urn) => !present.has(urn));
    return missing.length === 0 ? null : [...existing, ...missing];
  };
  const added = await rewrite(playlistUrn, withAdditions, stillWanted);
  return added ? 'added' : 'already-added';
}

/** Saves the order the listener made (`mine`) out of the list they were shown (`base`). */
export async function saveOwnedOrder(
  playlistUrn: string,
  base: readonly string[],
  mine: readonly string[],
): Promise<void> {
  if (!mine.every(isTrackUrn)) throw new PlaylistAppendError('unverified');
  await rewrite(playlistUrn, (existing) => mergeOrder(base, mine, existing));
}
