import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
  rename,
  writeTextFile,
} from '@tauri-apps/plugin-fs';
import { useAuthStore } from '../stores/auth';
import type { Track } from '../stores/player';
import { getSessionRevision } from './live-session';
import type { LyricLine, LyricsFit, LyricsResult, LyricsSource } from './lyrics';

const BASE_DIR = BaseDirectory.AppData;
const INDEX_PATH = 'offline-index.json';
/** Apart from the index: word times are large, and the index is written anew with every track. */
const LYRICS_PATH = 'offline-lyrics.json';

const RECENTLY_PLAYED_LIMIT = 60;
const FOLLOWING_TRACKS_LIMIT = 40;
/** Max lyrics entries to keep (old ones are evicted by cachedAt). */
const LYRICS_CACHE_LIMIT = 500;
/** Max unreferenced tracks to retain in tracksByUrn (beyond liked/following/recent). */
const EXTRA_TRACKS_LIMIT = 600;
const PERSIST_DEBOUNCE_MS = 1500;

export interface CachedLyrics {
  lines: LyricLine[] | null;
  plain: string | null;
  source: LyricsSource;
  duration?: number;
  fit?: LyricsFit | null;
  hearing?: number;
  voice?: LyricsResult['voice'];
  chosen?: boolean;
  askedAt?: number;
  search?: number;
  wordless?: boolean;
  cachedAt: number;
}

/** A playlist as last seen online: its header plus the order of its tracks. */
export interface CachedPlaylist<P = unknown> {
  playlist: P;
  trackUrns: string[];
  savedAt: number;
}

interface OfflineIndex {
  likedUrns: string[];
  likedOwnerUrn: string | null;
  followingUrns: string[];
  recentlyPlayedUrns: string[];
  tracksByUrn: Record<string, Track>;
  lyricsByUrn: Record<string, CachedLyrics>;
  /** Playlists opened online, so they open instantly and without a network. */
  playlistsByUrn: Record<string, CachedPlaylist>;
  /** The listener's own lists (playlists, followed artists) as they last came. */
  listsByName: Record<string, { ownerUrn: string; items: unknown[] }>;
  updatedAt: number | null;
}

let indexCache: OfflineIndex | null = null;
let loadPromise: Promise<OfflineIndex> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistPromise: Promise<void> = Promise.resolve();
let dirReady: Promise<void> | null = null;
let lyricsChanged = false;

function pruneTracksByUrn(index: OfflineIndex) {
  const keys = Object.keys(index.tracksByUrn);
  if (keys.length <= EXTRA_TRACKS_LIMIT) return;

  const pinned = new Set([
    ...index.likedUrns,
    ...index.followingUrns,
    ...index.recentlyPlayedUrns,
    ...Object.values(index.playlistsByUrn).flatMap((p) => p.trackUrns),
  ]);

  let unpinnedCount = 0;
  for (const key of keys) {
    if (!pinned.has(key)) unpinnedCount++;
  }

  let toRemove = unpinnedCount - EXTRA_TRACKS_LIMIT;
  if (toRemove <= 0) return;

  for (const key of keys) {
    if (toRemove <= 0) break;
    if (!pinned.has(key)) {
      delete index.tracksByUrn[key];
      toRemove--;
    }
  }
}

function ensureDir() {
  if (!dirReady) {
    dirReady = mkdir('', { baseDir: BASE_DIR, recursive: true }).catch(() => {});
  }
  return dirReady;
}

function cloneTrack(track: Track): Track {
  return {
    ...track,
    user: { ...track.user },
  };
}

/** The index is about to be written without them, so they go to their own file with it. */
function oldTexts(texts: OfflineIndex['lyricsByUrn'] = {}) {
  lyricsChanged = true;
  return texts;
}

/** `whole`: false when a file is there and did not open, as when another program holds it. */
async function readIndexFile(): Promise<{ index: OfflineIndex; whole: boolean }> {
  await ensureDir();
  let whole = true;
  /** Undefined when there is no such file, or what it holds is broken. */
  const read = async <T>(path: string): Promise<T | undefined> => {
    let raw: string;
    try {
      if (!(await exists(path, { baseDir: BASE_DIR }))) return undefined;
      raw = await readTextFile(path, { baseDir: BASE_DIR });
    } catch (error) {
      console.warn(`[OfflineIndex] ${path} did not open:`, error);
      whole = false;
      return undefined;
    }
    try {
      return JSON.parse(raw) ?? undefined;
    } catch (error) {
      console.warn(`[OfflineIndex] ${path} is broken:`, error);
      return undefined;
    }
  };

  const parsed = (await read<Partial<OfflineIndex>>(INDEX_PATH)) ?? {};
  const texts = await read<OfflineIndex['lyricsByUrn']>(LYRICS_PATH);
  const index: OfflineIndex = {
    likedOwnerUrn: typeof parsed.likedOwnerUrn === 'string' ? parsed.likedOwnerUrn : null,
    likedUrns: Array.isArray(parsed.likedUrns) ? parsed.likedUrns : [],
    followingUrns: Array.isArray(parsed.followingUrns) ? parsed.followingUrns : [],
    recentlyPlayedUrns: Array.isArray(parsed.recentlyPlayedUrns) ? parsed.recentlyPlayedUrns : [],
    tracksByUrn: parsed.tracksByUrn ?? {},
    // Older versions kept the texts here.
    lyricsByUrn: texts ?? oldTexts(parsed.lyricsByUrn),
    // Older index files have no playlists yet.
    playlistsByUrn: parsed.playlistsByUrn ?? {},
    listsByName: parsed.listsByName ?? {},
    updatedAt: parsed.updatedAt ?? null,
  };
  return { index, whole };
}

async function loadIndex(): Promise<OfflineIndex> {
  if (indexCache) {
    return indexCache;
  }

  if (!loadPromise) {
    loadPromise = readIndexFile()
      .then(({ index, whole }) => {
        // Only the cache is ever written. Half of it would go over a full file, so it serves this
        // one call, and the next one reads the files again.
        if (whole) indexCache = index;
        return index;
      })
      .finally(() => {
        loadPromise = null;
      });
  }

  return loadPromise;
}

/** Quitting in the middle of a write must not leave half a file: every saved text would be lost. */
async function replaceFile(path: string, text: string) {
  const draft = `${path}.tmp`;
  await writeTextFile(draft, text, { baseDir: BASE_DIR });
  await rename(draft, path, { oldPathBaseDir: BASE_DIR, newPathBaseDir: BASE_DIR });
}

function schedulePersist() {
  if (persistTimer) {
    clearTimeout(persistTimer);
  }

  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (!indexCache) return;

    pruneTracksByUrn(indexCache);
    // `undefined` leaves the texts out.
    const payload = JSON.stringify({ ...indexCache, lyricsByUrn: undefined });
    if (lyricsChanged) {
      lyricsChanged = false;
      const texts = JSON.stringify(indexCache.lyricsByUrn);
      persistPromise = persistPromise
        .then(() => ensureDir())
        .then(() => replaceFile(LYRICS_PATH, texts))
        .catch((error) => {
          // They go with the next save.
          lyricsChanged = true;
          console.warn('[OfflineIndex] Failed to save lyrics:', error);
        });
    }
    persistPromise = persistPromise
      .then(() => ensureDir())
      .then(() => replaceFile(INDEX_PATH, payload))
      .catch((error) => console.warn('[OfflineIndex] Failed to save:', error));
  }, PERSIST_DEBOUNCE_MS);
}

export async function rememberTracks(tracks: Track[]) {
  if (tracks.length === 0) return;

  const index = await loadIndex();
  let changed = false;

  for (const track of tracks) {
    if (!track?.urn) continue;
    index.tracksByUrn[track.urn] = cloneTrack(track);
    changed = true;
  }

  if (changed) {
    schedulePersist();
  }
}

export async function rememberLikedTracks(tracks: Track[]) {
  const owner = useAuthStore.getState().ownerUrn;
  if (!owner) return;
  const revision = getSessionRevision();
  const index = await loadIndex();
  if (revision !== getSessionRevision() || owner !== useAuthStore.getState().ownerUrn) return;
  index.likedOwnerUrn = owner;
  for (const track of tracks) {
    if (!track?.urn) continue;
    index.tracksByUrn[track.urn] = cloneTrack(track);
  }

  index.likedUrns = tracks.map((track) => track.urn);
  index.updatedAt = Date.now();
  schedulePersist();
}

export async function getOfflineLikedTracks() {
  const owner = useAuthStore.getState().ownerUrn;
  if (!owner) return [];
  const revision = getSessionRevision();
  const index = await loadIndex();
  // Legacy snapshots have no owner. Never guess which account they belong to.
  if (
    revision !== getSessionRevision() ||
    owner !== index.likedOwnerUrn ||
    owner !== useAuthStore.getState().ownerUrn
  )
    return [];
  return index.likedUrns
    .map((urn) => index.tracksByUrn[urn])
    .filter((track): track is Track => Boolean(track));
}

/** Keeps one of the listener's own lists; call it once every page of it is in. */
export const rememberList = <T>(name: string, items: T[]) => changeList<T>(name, () => items);

export async function changeList<T>(name: string, change: (kept: T[]) => T[]) {
  const { ownerUrn } = useAuthStore.getState();
  if (!ownerUrn) return;
  const revision = getSessionRevision();
  const index = await loadIndex();
  if (revision !== getSessionRevision()) return;
  const kept = index.listsByName[name];
  const items = change(kept?.ownerUrn === ownerUrn ? (kept.items as T[]) : []);
  index.listsByName[name] = { ownerUrn, items };
  schedulePersist();
}

/** The list as it last came, for the account that is signed in. */
export async function getOfflineList<T>(name: string): Promise<T[]> {
  const kept = (await loadIndex()).listsByName[name];
  return kept && kept.ownerUrn === useAuthStore.getState().ownerUrn ? (kept.items as T[]) : [];
}

export async function getOfflineTracksByUrns(urns: string[]) {
  const index = await loadIndex();
  return urns
    .map((urn) => index.tracksByUrn[urn])
    .filter((track): track is Track => Boolean(track));
}

/** Remembers a playlist header and its full track list (call once every page is loaded). */
export async function rememberPlaylist<P extends { urn: string }>(playlist: P, tracks: Track[]) {
  const index = await loadIndex();
  for (const track of tracks) {
    if (track?.urn) index.tracksByUrn[track.urn] = cloneTrack(track);
  }
  index.playlistsByUrn[playlist.urn] = {
    playlist,
    trackUrns: tracks.filter((t) => t?.urn).map((t) => t.urn),
    savedAt: Date.now(),
  };
  schedulePersist();
}

/** The last saved copy of a playlist, or null if it was never opened online. */
export async function getOfflinePlaylist<P>(
  urn: string,
): Promise<{ playlist: P; tracks: Track[] } | null> {
  const index = await loadIndex();
  const entry = index.playlistsByUrn[urn];
  if (!entry) return null;
  const tracks = entry.trackUrns
    .map((u) => index.tracksByUrn[u])
    .filter((track): track is Track => Boolean(track));
  return { playlist: entry.playlist as P, tracks };
}

export async function rememberFollowingTracks(tracks: Track[]) {
  if (tracks.length === 0) return;
  const index = await loadIndex();
  for (const track of tracks) {
    if (!track?.urn) continue;
    index.tracksByUrn[track.urn] = cloneTrack(track);
  }
  index.followingUrns = tracks.slice(0, FOLLOWING_TRACKS_LIMIT).map((t) => t.urn);
  schedulePersist();
}

export async function getOfflineFollowingTracks() {
  const index = await loadIndex();
  return index.followingUrns
    .map((urn) => index.tracksByUrn[urn])
    .filter((track): track is Track => Boolean(track));
}

export async function rememberRecentlyPlayed(track: Track) {
  if (!track?.urn) return;
  const index = await loadIndex();
  index.tracksByUrn[track.urn] = cloneTrack(track);
  // Prepend, dedupe, trim to limit
  const filtered = index.recentlyPlayedUrns.filter((u) => u !== track.urn);
  index.recentlyPlayedUrns = [track.urn, ...filtered].slice(0, RECENTLY_PLAYED_LIMIT);
  schedulePersist();
}

export async function getRecentlyPlayed() {
  const index = await loadIndex();
  return index.recentlyPlayedUrns
    .map((urn) => index.tracksByUrn[urn])
    .filter((track): track is Track => Boolean(track));
}

/* ── Lyrics cache ──────────────────────────────────────────── */

/** Save lyrics for a track URN. Pass the full LyricsResult. */
export async function rememberLyrics(trackUrn: string, result: LyricsResult): Promise<void> {
  if (!trackUrn || (!result.synced?.length && !result.plain && !result.wordless)) return;
  const index = await loadIndex();
  index.lyricsByUrn[trackUrn] = {
    lines: result.synced ?? null,
    plain: result.plain,
    source: result.source,
    duration: result.duration,
    fit: result.fit,
    hearing: result.hearing,
    voice: result.voice,
    chosen: result.chosen,
    askedAt: result.askedAt,
    search: result.search,
    wordless: result.wordless,
    cachedAt: Date.now(),
  };
  // Evict oldest entries if over limit
  const entries = Object.entries(index.lyricsByUrn).filter(([, text]) => !text.chosen);
  if (entries.length > LYRICS_CACHE_LIMIT) {
    entries.sort((a, b) => a[1].cachedAt - b[1].cachedAt);
    const toDelete = entries.slice(0, entries.length - LYRICS_CACHE_LIMIT);
    for (const [urn] of toDelete) delete index.lyricsByUrn[urn];
  }
  lyricsChanged = true;
  schedulePersist();
}

/** Adds to a stored text what was learned about it later. */
export async function noteLyrics(
  trackUrn: string,
  note: Partial<
    Pick<CachedLyrics, 'duration' | 'fit' | 'hearing' | 'voice' | 'chosen' | 'askedAt' | 'search'>
  >,
): Promise<void> {
  const text = (await loadIndex()).lyricsByUrn[trackUrn];
  if (!text) return;
  Object.assign(text, note);
  lyricsChanged = true;
  schedulePersist();
}

/** Remove cached lyrics for a track URN (e.g. when user triggers manual search). */
export async function forgetLyrics(trackUrn: string): Promise<void> {
  if (!trackUrn) return;
  const index = await loadIndex();
  if (index.lyricsByUrn[trackUrn]) {
    delete index.lyricsByUrn[trackUrn];
    lyricsChanged = true;
    schedulePersist();
  }
}

/** Get cached lyrics for a track URN, or null if not cached. */
export async function getOfflineLyrics(trackUrn: string): Promise<LyricsResult | null> {
  if (!trackUrn) return null;
  const index = await loadIndex();
  const cached = index.lyricsByUrn[trackUrn];
  if (!cached) return null;
  return {
    synced: cached.lines,
    plain: cached.plain,
    source: cached.source,
    language: null,
    duration: cached.duration,
    fit: cached.fit,
    hearing: cached.hearing,
    voice: cached.voice,
    chosen: cached.chosen,
    askedAt: cached.askedAt,
    search: cached.search,
    wordless: cached.wordless,
  };
}
