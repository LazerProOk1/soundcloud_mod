import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ImportItem } from '../lib/import-match';
import { tauriStorage } from '../lib/tauri-storage';
import type { Track } from './player';

/** duplicate: the SoundCloud match is already in this import under another row. */
export type ImportRowState = 'pending' | 'found' | 'missing' | 'duplicate';

export interface ImportRow extends ImportItem {
  /** Stable id inside the job: rows can be removed while the search runs. */
  key: number;
  state: ImportRowState;
  track?: Track;
}

/** running: searching · paused: SoundCloud refused, waits for "Continue" · done: saved. */
export type ImportStatus = 'running' | 'paused' | 'done';

export interface ImportJob {
  id: string;
  title: string;
  createdAt: number;
  status: ImportStatus;
  rows: ImportRow[];
  /** SoundCloud playlist the found tracks were saved to. */
  playlistUrn?: string | null;
  /** Overflow playlists "Title (2)", "Title (3)"… (SoundCloud holds 500 tracks per playlist). */
  extraPlaylistUrns?: string[];
  /** Tracks this import has put into them: one that is gone since was removed by the listener. */
  savedUrns?: string[];
}

interface ImportsState {
  jobs: ImportJob[];
  add: (title: string, items: ImportItem[]) => string;
  setRow: (id: string, key: number, row: Partial<ImportRow>) => void;
  removeRow: (id: string, key: number) => void;
  /** Not-found rows go back to the search queue. */
  requeueMissing: (id: string) => void;
  update: (id: string, patch: Partial<ImportJob>) => void;
  remove: (id: string) => void;
}

function slim(track: Track): Track {
  // Keep only what the rows and the player need, so the persisted file stays small.
  const { id, urn, title, artwork_url, duration, user, permalink_url, access } = track;
  return { id, urn, title, artwork_url, duration, user, permalink_url, access } as Track;
}

const importId = (time: number) => `imp-${time.toString(36)}`;

const patchJob = (jobs: ImportJob[], id: string, fn: (j: ImportJob) => ImportJob) =>
  jobs.map((j) => (j.id === id ? fn(j) : j));

/**
 * Imports from other services, kept on this device: the playlist shows every song name right
 * away and fills in as SoundCloud matches are found in the background.
 */
export const useImportsStore = create<ImportsState>()(
  persist(
    (set, get) => ({
      jobs: [],
      add: (title, items) => {
        // Two can be added in the same millisecond, and each needs an id of its own.
        let time = Date.now();
        while (get().jobs.some((j) => j.id === importId(time))) time++;
        const id = importId(time);
        // The same song listed twice in the source is imported once.
        const seen = new Set<string>();
        items = items.filter((it) => {
          const k = it.urn ?? `${it.artist}|${it.title}`.toLowerCase().replace(/\s+/g, ' ').trim();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const job: ImportJob = {
          id,
          title,
          createdAt: Date.now(),
          status: 'running',
          rows: items.map((it, key) => ({ ...it, key, state: 'pending' })),
        };
        set((s) => ({ jobs: [job, ...s.jobs] }));
        return id;
      },
      setRow: (id, key, row) =>
        set((s) => ({
          jobs: patchJob(s.jobs, id, (j) => ({
            ...j,
            rows: j.rows.map((r) =>
              r.key === key
                ? { ...r, ...row, ...(row.track ? { track: slim(row.track) } : {}) }
                : r,
            ),
          })),
        })),
      requeueMissing: (id) =>
        set((s) => ({
          jobs: patchJob(s.jobs, id, (j) => ({
            ...j,
            rows: j.rows.map((r) => (r.state === 'missing' ? { ...r, state: 'pending' } : r)),
          })),
        })),
      removeRow: (id, key) =>
        set((s) => ({
          jobs: patchJob(s.jobs, id, (j) => ({ ...j, rows: j.rows.filter((r) => r.key !== key) })),
        })),
      update: (id, patch) =>
        set((s) => ({ jobs: patchJob(s.jobs, id, (j) => ({ ...j, ...patch })) })),
      remove: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
    }),
    {
      name: 'sc-imports',
      storage: createJSONStorage(() => tauriStorage),
      version: 2,
      migrate: (state, version) => {
        const st = state as { jobs: ImportJob[] };
        // v0 rows had no key: number them in order.
        if (version < 1) {
          st.jobs = st.jobs.map((j) => ({ ...j, rows: j.rows.map((r, key) => ({ ...r, key })) }));
        }
        // v1 did not write down what was saved. A finished import has saved all it found.
        if (version < 2) {
          st.jobs = st.jobs.map((j) =>
            j.status === 'done' && j.playlistUrn ? { ...j, savedUrns: foundUrns(j) } : j,
          );
        }
        return st as ImportsState;
      },
    },
  ),
);

/** The tracks found for an import, each once. */
export function foundUrns(job: ImportJob): string[] {
  return [...new Set(job.rows.flatMap((r) => (r.track ? [r.track.urn] : [])))];
}

export function importCounts(job: ImportJob) {
  let found = 0;
  let done = 0;
  for (const r of job.rows) {
    if (r.state !== 'pending') done++;
    if (r.state === 'found') found++;
  }
  return { found, done, total: job.rows.length };
}
