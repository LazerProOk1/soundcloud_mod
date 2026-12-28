import { useEffect, useState, useSyncExternalStore } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import { getCacheInfos, listCachedUrns } from './cache';

/** Where a downloaded track lives: the protected likes folder or the evictable cache. */
export type CacheKind = 'liked' | 'temp';

const kinds = new Map<string, Promise<CacheKind | null>>();
// Files move between folders (likes get cached, cache gets cleared): forget on any change.
useCachedUrnsStore.subscribe(() => kinds.clear());

export interface CacheLikesProgress {
  /** full: stopped, because there is no room left on the disk. */
  phase: 'start' | 'progress' | 'done' | 'cancelled' | 'full';
  total: number;
  done: number;
  failed: number;
  skipped: number;
  urn?: string | null;
}

export const isRunOver = ({ phase }: CacheLikesProgress) =>
  phase !== 'start' && phase !== 'progress';

// While saving to the protected folder, re-read what is really on disk (at most once a
// second, and at the end) and forget folder lookups: files may have just moved there.
// The progress event names every processed track, failed ones too, so it can't mark them.
let resyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastRunFailed = 0;
/** Tracks the last save-for-offline run could not fetch (kept until the next run ends). */
export function getLastRunFailed(): number {
  return lastRunFailed;
}
let version = 0;
const versionListeners = new Set<() => void>();
/** Bumps when folder lookups were forgotten, so badges and buttons look again. */
export function useCacheKindsVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      versionListeners.add(cb);
      return () => versionListeners.delete(cb);
    },
    () => version,
  );
}
async function resyncOnDisk() {
  // The list goes first: whoever looks again asks only about the files on it.
  useCachedUrnsStore.getState().markManyCached(await listCachedUrns().catch(() => []));
  kinds.clear();
  version++;
  for (const l of versionListeners) l();
}
if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
  void import('@tauri-apps/api/event').then(({ listen }) =>
    listen<CacheLikesProgress>('track:cache-likes-progress', ({ payload }) => {
      if (isRunOver(payload)) {
        lastRunFailed = payload.failed;
        if (resyncTimer) clearTimeout(resyncTimer);
        resyncTimer = null;
        void resyncOnDisk();
      } else if (!resyncTimer) {
        resyncTimer = setTimeout(() => {
          resyncTimer = null;
          void resyncOnDisk();
        }, 1000);
      }
    }),
  );
}

const kindOf = (path: string | undefined): CacheKind | null =>
  path ? (/[\\/]audio_liked[\\/]/.test(path) ? 'liked' : 'temp') : null;

/** Tracks asked about in this turn: a page with two hundred covers asks once, not two hundred times. */
let asked: { urns: string[]; paths: ReturnType<typeof getCacheInfos> } | null = null;

function lookup(urn: string): Promise<CacheKind | null> {
  let kind = kinds.get(urn);
  if (!kind) {
    if (!asked) {
      const urns: string[] = [];
      const paths = Promise.resolve().then(() => {
        asked = null;
        return getCacheInfos(urns);
      });
      asked = { urns, paths };
    }
    asked.urns.push(urn);
    kind = asked.paths.then((infos) => kindOf(infos[urn]?.path)).catch(() => null);
    kinds.set(urn, kind);
  }
  return kind;
}

/** How many of these tracks are not yet in the protected likes folder. */
export async function countNotProtected(urns: string[]): Promise<number> {
  const onDisk = useCachedUrnsStore.getState().urns;
  const cached = urns.filter((urn) => onDisk.has(urn));
  if (cached.length === 0) return urns.length;

  const infos = await getCacheInfos(cached).catch(() => ({}) as Record<string, { path: string }>);
  let liked = 0;
  for (const urn of cached) {
    const kind = kindOf(infos[urn]?.path);
    if (!kind) continue;
    kinds.set(urn, Promise.resolve(kind));
    if (kind === 'liked') liked += 1;
  }
  return urns.length - liked;
}

/** Cache kind of a track, or null when it is not on disk. One lookup per track. */
export function useCacheKind(urn: string): CacheKind | null {
  const cached = useCachedUrnsStore((s) => s.urns.has(urn));
  const kindsVersion = useCacheKindsVersion();
  const [kind, setKind] = useState<CacheKind | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version re-runs the lookup
  useEffect(() => {
    if (!cached) {
      setKind(null);
      return;
    }
    let alive = true;
    void lookup(urn).then((k) => {
      if (alive) setKind(k);
    });
    return () => {
      alive = false;
    };
  }, [urn, cached, kindsVersion]);
  return cached ? (kind ?? 'temp') : null;
}
