import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import i18n from '../i18n';
import { useAuthStore } from '../stores/auth';
import { foundUrns, importCounts, useImportsStore } from '../stores/imports';
import type { Track } from '../stores/player';
import { ApiError, api } from './api';
import { type ImportItem, matchScore } from './import-match';
import {
  appendToOwnedPlaylist,
  PLAYLIST_LIMIT,
  PlaylistAppendError,
  readOwnedTracks,
} from './playlist-append';
import { isPlaylistUrn } from './playlist-list';
import { queryClient } from './query-client';
import { isBusy } from './server-busy';

export type { ImportItem };

export interface ImportList {
  source: string;
  title: string;
  tracks: ImportItem[];
}

/** Yandex Music / Spotify / SoundCloud link → track list (Rust does the fetching). */
export function fetchLinkList(url: string): Promise<ImportList> {
  return invoke<ImportList>('import_fetch_link', { url });
}

/** Best SoundCloud upload of a song (artist + title + length must agree), or null. */
export async function matchOnSoundCloud(
  item: ImportItem,
  /** Throw network errors instead of returning null (the import retries them). */
  { throwOnError = false } = {},
): Promise<Track | null> {
  const q = `${item.artist} ${item.title}`.trim();
  if (!q) return null;
  try {
    const res = await api<{ collection: Track[] }>(
      `/tracks?q=${encodeURIComponent(q)}&limit=6&linked_partitioning=true&access=playable,preview,blocked`,
      { silent: true },
    );
    let best: { track: Track; score: number } | null = null;
    for (const tr of res.collection ?? []) {
      const score = matchScore(item, tr);
      if (score < 2) continue;
      // Same score: the more played upload is usually the official one, not a re-upload.
      const plays = (t: Track) => t.playback_count ?? 0;
      if (!best || score > best.score || (score === best.score && plays(tr) > plays(best.track))) {
        best = { track: tr, score };
      }
    }
    return best?.track ?? null;
  } catch (e) {
    // A refusal stops the caller; a network error is thrown too, so the import can retry
    // instead of marking a song "not found" that was never really searched.
    if (isRefusal(e) || isBusy(e) || throwOnError) throw e;
    return null;
  }
}

const RETRY_DELAYS_MS = [3000, 8000];

/** True when SoundCloud refused the request: too many requests or access blocked. */
export function isRefusal(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 429 || e.status === 403);
}

/** Pause between searches so a big import does not look like a bot to SoundCloud. */
const SEARCH_GAP_MS = 1000;
const running = new Set<string>();

/** Answers that speak of one track: it is closed or gone. Any other failure passes with time. */
const NO_SUCH_TRACK = [400, 403, 404, 410];

async function findOnSoundCloud(item: ImportItem): Promise<Track | null> {
  if (!item.urn) return matchOnSoundCloud(item, { throwOnError: true });
  try {
    return await api<Track>(`/tracks/${encodeURIComponent(item.urn)}`, { silent: true });
  } catch (e) {
    if (!(e instanceof ApiError && NO_SUCH_TRACK.includes(e.status))) throw e;
    // A 403 closes this one track or everything: the search, refused as well, tells which.
    if (e.status === 403) await matchOnSoundCloud(item, { throwOnError: true });
    return null;
  }
}

/** Null while SoundCloud is still making it: the number it has until then is good for nothing. */
async function createPlaylist(title: string, urns: string[]): Promise<string | null> {
  const created = await api<{ urn?: string }>('/playlists', {
    method: 'POST',
    body: JSON.stringify({
      playlist: { title, sharing: 'private', tracks: urns.map((urn) => ({ urn })) },
    }),
  });
  return created?.urn && isPlaylistUrn(created.urn) ? created.urn : null;
}

/**
 * Saves the found tracks into the import's private playlists: "Title", then "Title (2)",
 * "Title (3)"… since SoundCloud holds 500 tracks per playlist. On a repeat run the playlists are
 * read first and only missing tracks are added (filling free room, then new playlists). A track
 * that was `saved` before and is not there now was removed by hand: it does not come back. Every
 * step is told to `keep` at once: a run that breaks off goes on from there and does not make a
 * playlist a second time.
 */
async function saveToPlaylists(
  title: string,
  owned: string[],
  urns: string[],
  saved: string[],
  keep: (playlists: string[], saved: string[]) => void,
): Promise<void> {
  const contents = await Promise.all(owned.map(readOwnedTracks));
  const have = new Set(contents.flat());
  const done = new Set([...saved, ...urns.filter((u) => have.has(u))]);
  const result = [...owned];
  const note = (part: string[]) => {
    for (const urn of part) done.add(urn);
    if (done.size > 0) keep(result, [...done]);
  };
  note([]);
  let left = urns.filter((u) => !done.has(u));
  for (const [i, urn] of owned.entries()) {
    const part = left.slice(0, Math.max(0, PLAYLIST_LIMIT - contents[i].length));
    if (part.length === 0) continue;
    await appendToOwnedPlaylist(urn, part);
    note(part);
    left = left.slice(part.length);
    queryClient.invalidateQueries({ queryKey: ['playlist', urn] }).catch(() => undefined);
  }
  for (let n = result.length; left.length > 0; n++) {
    const part = left.slice(0, PLAYLIST_LIMIT);
    const created = await createPlaylist(n === 0 ? title : `${title} (${n + 1})`, part);
    if (created) result.push(created);
    note(part);
    left = left.slice(PLAYLIST_LIMIT);
  }
  queryClient.invalidateQueries({ queryKey: ['me', 'playlists'] }).catch(() => undefined);
}

/**
 * Searches the pending rows of an import one at a time, in the background, and saves the found
 * tracks as a SoundCloud playlist at the end. A refusal from SoundCloud pauses the import.
 */
export async function runImport(id: string): Promise<void> {
  if (running.has(id)) return;
  running.add(id);
  const store = useImportsStore.getState;
  try {
    store().update(id, { status: 'running' });
    let searched = 0;
    for (;;) {
      const job = store().jobs.find((j) => j.id === id);
      if (!job) return; // removed while running
      const index = job.rows.findIndex((r) => r.state === 'pending');
      if (index < 0) break;
      const row = job.rows[index];
      if (searched > 0 && !row.urn) await new Promise((r) => setTimeout(r, SEARCH_GAP_MS));
      let track: Track | null = null;
      for (let attempt = 0; ; attempt++) {
        try {
          track = await findOnSoundCloud(row);
          break;
        } catch (e) {
          if (isRefusal(e)) {
            store().update(id, { status: 'paused' });
            toast.error(i18n.t('import.refused'));
            return;
          }
          // Network trouble: try again a bit later; after the last try it counts as not found.
          if (attempt >= RETRY_DELAYS_MS.length) break;
          await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        }
      }
      if (!row.urn) searched++;
      const taken =
        !!track &&
        (store()
          .jobs.find((j) => j.id === id)
          ?.rows.some(
            (r) => r.key !== row.key && r.state === 'found' && r.track?.urn === track.urn,
          ) ??
          false);
      store().setRow(
        id,
        row.key,
        !track ? { state: 'missing' } : taken ? { state: 'duplicate' } : { state: 'found', track },
      );
    }

    const job = store().jobs.find((j) => j.id === id);
    if (!job) return;
    const urns = foundUrns(job);
    // A search run again on a saved import adds to its playlists instead of making new ones.
    const owned = [job.playlistUrn, ...(job.extraPlaylistUrns ?? [])].filter(
      (u): u is string => !!u && isPlaylistUrn(u),
    );
    if (urns.length > 0) {
      await saveToPlaylists(
        job.title,
        owned,
        urns,
        job.savedUrns ?? [],
        ([playlistUrn, ...extraPlaylistUrns], savedUrns) =>
          store().update(id, { playlistUrn, extraPlaylistUrns, savedUrns }),
      );
    }
    store().update(id, { status: 'done' });
    const { found, total } = importCounts(job);
    toast.success(i18n.t('import.done', { found, total, title: job.title }));
  } catch (e) {
    // Saving the playlist failed: keep the found tracks, let the user retry.
    store().update(id, { status: 'paused' });
    toast.error(
      isRefusal(e)
        ? i18n.t('import.refused')
        : e instanceof PlaylistAppendError
          ? i18n.t('playlist.appendUnverified')
          : String(e),
    );
  } finally {
    running.delete(id);
  }
}

/** Picks up imports the app was closed in the middle of, once it is known whose they are. */
export function resumeImports() {
  const run = () => {
    for (const j of useImportsStore.getState().jobs)
      if (j.status === 'running') void runImport(j.id);
  };
  const go = () => {
    if (useAuthStore.getState().user) return run();
    const off = useAuthStore.subscribe(({ user }) => {
      if (!user) return;
      off();
      run();
    });
  };
  if (useImportsStore.persist.hasHydrated()) go();
  else useImportsStore.persist.onFinishHydration(go);
}
