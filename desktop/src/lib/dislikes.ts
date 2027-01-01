import { type QueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuthStore } from '../stores/auth';
import { dislikesOf, useLibraryLocalStore } from '../stores/library-local';
import type { Track } from '../stores/player';
import { api } from './api';
import { recordEvent } from './events';
import { getSessionRevision, subscribeSession } from './live-session';
import { untilAnswered } from './server-busy';

const _dislikedUrns = new Map<string, boolean>();
const _inflightStatus = new Map<string, Promise<boolean>>();
let _bulkLoaded = false;
const _listeners = new Set<() => void>();
/** Songs whose change is on its way, one at a time: two would reach the server in any order. */
const _sending = new Set<string>();
/** When a dislike was last changed here, by a count of the changes. */
const _changed = new Map<string, number>();
let _changes = 0;

function notify() {
  for (const l of _listeners) l();
}

// Songs that one account dislikes must not be skipped for the next one.
subscribeSession(() => {
  _dislikedUrns.clear();
  _inflightStatus.clear();
  _bulkLoaded = false;
  _sending.clear();
  _changed.clear();
  notify();
});

const noteChange = (urn: string) => _changed.set(urn, ++_changes);

/** Whether an answer that was asked for after so many changes still says something of a song. */
const isFresh = (urn: string, asked: number) =>
  !_sending.has(urn) && (_changed.get(urn) ?? 0) <= asked;

export function setDislikedUrn(urn: string, disliked: boolean) {
  if (disliked) {
    _dislikedUrns.set(urn, true);
  } else {
    _dislikedUrns.delete(urn);
  }
  notify();
}

export function isUrnDisliked(urn: string): boolean {
  return _dislikedUrns.has(urn);
}

const subscribe = (cb: () => void) => {
  _listeners.add(cb);
  return () => _listeners.delete(cb);
};

/** How many tracks are disliked (the server's full list once loaded, see loadAllDislikedIds). */
export const useDislikedCount = (): number =>
  useSyncExternalStore(subscribe, () => _dislikedUrns.size);

/** The dislikes this device keeps for the account that is open. */
export function useKeptDislikes(): Track[] {
  const owner = useAuthStore((s) => s.ownerUrn);
  const kept = useLibraryLocalStore((s) => s.disliked);
  return useMemo(() => dislikesOf(kept, owner), [kept, owner]);
}

/** Whether the server's full list is in: until then a zero may be wrong. */
export const useDislikesKnown = (): boolean => useSyncExternalStore(subscribe, () => _bulkLoaded);

interface DislikesPage {
  collection: Track[];
  next_href: string | null;
}

/**
 * Every disliked track from the server, including ones disliked in another client that uses the
 * same account and server. Pages load one after another. Shape follows the upstream
 * SoundCloud-Desktop client (MIT).
 */
export function useDislikedTracks() {
  const revision = useSyncExternalStore(subscribeSession, getSessionRevision);
  const query = useInfiniteQuery({
    queryKey: ['me', 'dislikes', revision],
    queryFn: async ({ pageParam }) => {
      const asked = _changes;
      const page = await api<DislikesPage>(`/dislikes${pageParam}`);
      for (const { urn } of page.collection) if (isFresh(urn, asked)) _dislikedUrns.set(urn, true);
      if (page.collection.length > 0) notify();
      return page;
    },
    initialPageParam: '?limit=50',
    getNextPageParam: (last) => last.next_href ?? undefined,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const tracks = useMemo(
    () => query.data?.pages.flatMap((page) => page.collection) ?? [],
    [query.data],
  );
  return { ...query, tracks };
}

/** Fetch dislike status once per URN session-wide. Result is cached in the global store. */
export async function fetchDislikeStatus(urn: string): Promise<boolean> {
  if (_dislikedUrns.has(urn)) return true;
  const existing = _inflightStatus.get(urn);
  if (existing) return existing;
  const asked = _changes;
  const p = api<{ disliked: boolean }>(`/dislikes/status/${encodeURIComponent(urn)}`)
    .then((r) => {
      if (r.disliked && isFresh(urn, asked)) setDislikedUrn(urn, true);
      return isUrnDisliked(urn);
    })
    .catch(() => false)
    .finally(() => {
      _inflightStatus.delete(urn);
    });
  _inflightStatus.set(urn, p);
  return p;
}

/** Hook: subscribe to dislike state and trigger fetch on mount. */
export function useDislikeStatus(urn: string | undefined): boolean {
  const disliked = useSyncExternalStore(
    (cb) => {
      _listeners.add(cb);
      return () => _listeners.delete(cb);
    },
    () => (urn ? _dislikedUrns.has(urn) : false),
  );
  useEffect(() => {
    if (urn) fetchDislikeStatus(urn);
  }, [urn]);
  return disliked;
}

/**
 * Loads the ids of every disliked track into the local cache, once after signing in: the auto-skip in
 * audio.ts has to know them without asking the server.
 */
export async function loadAllDislikedIds(): Promise<void> {
  if (_bulkLoaded) return;
  try {
    const revision = getSessionRevision();
    const asked = _changes;
    const r = await untilAnswered(
      () => api<{ ids: string[] }>('/dislikes/ids'),
      () => revision === getSessionRevision(),
    );
    for (const id of r.ids) {
      const urn = id.startsWith('soundcloud:tracks:') ? id : `soundcloud:tracks:${id}`;
      if (isFresh(urn, asked)) _dislikedUrns.set(urn, true);
    }
    _bulkLoaded = true;
    notify();
  } catch {
    /* fetchDislikeStatus asks for one track at a time instead */
  }
}

/** Shows the change at once. What the server will not have is undone, unless a newer press came. */
export async function toggleDislike(
  qc: QueryClient,
  track: Track,
  nowDisliked: boolean,
): Promise<void> {
  const { urn } = track;
  const revision = getSessionRevision();
  const { ownerUrn } = useAuthStore.getState();
  const { rememberDislike } = useLibraryLocalStore.getState();
  setDislikedUrn(urn, nowDisliked);
  rememberDislike(track, nowDisliked, ownerUrn);
  noteChange(urn);
  if (nowDisliked) recordEvent('dislike', urn);
  // The press before this one is still on its way, and sends this one after it.
  if (_sending.has(urn)) return;
  _sending.add(urn);

  let onServer = !nowDisliked;
  for (;;) {
    const press = _changed.get(urn);
    const disliked = isUrnDisliked(urn);
    try {
      await api(`/dislikes/${encodeURIComponent(urn)}`, {
        method: disliked ? 'POST' : 'DELETE',
        body: disliked ? JSON.stringify(track) : undefined,
      });
      onServer = disliked;
      if (isUrnDisliked(urn) === onServer) break;
    } catch {
      if (revision !== getSessionRevision()) {
        rememberDislike(track, onServer, ownerUrn);
        return;
      }
      // Without an answer nobody knows what the server has: a newer press goes in any case.
      if (_changed.get(urn) === press) {
        setDislikedUrn(urn, onServer);
        rememberDislike(track, onServer, ownerUrn);
        break;
      }
    }
  }
  _sending.delete(urn);
  noteChange(urn);
  qc.invalidateQueries({ queryKey: ['me', 'dislikes'] });
}
