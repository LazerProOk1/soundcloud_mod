import {
  type DefaultError,
  type InfiniteData,
  type QueryKey,
  type QueryState,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useAuthStore } from '../stores/auth';
import { useLibraryLocalStore } from '../stores/library-local';
import type { Track } from '../stores/player';
import { usePlayerStore } from '../stores/player';
import { usePlaylistDraftStore } from '../stores/playlist-draft';
import { useSettingsStore } from '../stores/settings';
import { unsentLikes, useUnsentLikes } from '../stores/unsent-likes';
import { api } from './api';
import { isTrackBlocked } from './blocked-artists';
import { initLikedUrns } from './likes';
import {
  hasListMoved,
  isListComing,
  isListPartial,
  type Late,
  type ListSync,
  listPause,
} from './list-sync';
import { getSessionRevision, subscribeSession } from './live-session';
import { rememberFollowingTracks, rememberTracks } from './offline-index';
import { joinOwnList } from './own-list';
import { appendToOwnedPlaylist, saveOwnedOrder } from './playlist-append';
import { isPlaylistUrn, type PlaylistDraft } from './playlist-list';
import { savePlaylist } from './playlist-save';
import { isBusy, untilFree } from './server-busy';
import {
  type KeptCopy,
  keptLikes,
  keptList,
  noteTakenBack,
  readSiteList,
  readSitePlaylist,
  type SiteList,
} from './site-lists';
import { tracksByUrn } from './tracks-by-urn';
import { withUnsent } from './unsent-likes';

/* ── Types ─────────────────────────────────────────────────────── */

export type FeedOrigin = Track & {
  track_count?: number;
  set_type?: string;
  tracks?: Track[];
};

export interface FeedItem {
  type: string;
  created_at: string;
  origin: FeedOrigin;
}

export interface PagedResponse<T> {
  collection: T[];
  page: number;
  page_size: number;
  has_more: boolean;
  sync?: ListSync | null;
}

type TrackPage = PagedResponse<Track>;

export interface Comment {
  id: number;
  urn: string;
  body: string;
  created_at: string;
  timestamp: number | null;
  track_id: number;
  user: {
    id: number;
    urn: string;
    username: string;
    avatar_url: string;
    permalink_url: string;
  };
}

export interface Playlist {
  id: number;
  urn: string;
  title: string;
  permalink_url?: string;
  description: string | null;
  duration: number;
  artwork_url: string | null;
  genre: string;
  tag_list: string;
  track_count: number;
  likes_count: number;
  repost_count: number;
  created_at: string;
  last_modified: string;
  sharing: string;
  playlist_type: string;
  user_favorite?: boolean;
  tracks: Track[];
  user: {
    id: number;
    urn: string;
    username: string;
    avatar_url: string;
    permalink_url: string;
    followers_count?: number;
    track_count?: number;
  };
}

export interface SCUser {
  id: number;
  urn: string;
  username: string;
  avatar_url: string;
  permalink_url: string;
  followers_count?: number;
  followings_count?: number;
  track_count?: number;
  city?: string | null;
  country?: string | null;
}

export interface UserProfile extends SCUser {
  permalink: string;
  created_at: string;
  last_modified: string;
  first_name: string;
  last_name: string;
  full_name: string;
  description: string | null;
  country: string | null;
  public_favorites_count: number;
  reposts_count: number;
  plan: string;
  website_title: string | null;
  website: string | null;
  comments_count: number;
  online: boolean;
  likes_count: number;
  playlist_count: number;
}

export interface WebProfile {
  id: number;
  kind: string;
  service: string;
  title: string;
  url: string;
  username?: string;
}

const SHORT_CACHE_MS = 1000 * 60 * 2;
const MEDIUM_CACHE_MS = 1000 * 60 * 5;
const INFINITE_GC_MS = 1000 * 60 * 3;

/* ── Helpers ───────────────────────────────────────────────────── */

function flattenCollectionPages<T>(pages: Array<{ collection: T[] }> | undefined): T[] {
  return pages?.flatMap((p) => p?.collection ?? []) ?? [];
}

export function dedupeByKey<T, K>(items: T[], getKey: (item: T) => K): T[] {
  const seen = new Set<K>();
  const unique: T[] = [];
  for (const item of items) {
    const key = getKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

interface PagedQueryOptions<T> {
  queryKey: QueryKey;
  /** Builds the URL for a given page index. limit and page are appended automatically. */
  url: (page: number, limit: number) => string;
  limit?: number;
  staleTime?: number;
  gcTime?: number;
  enabled?: boolean;
  maxPages?: number;
  /** Auto-fetch all pages until exhausted. Use sparingly. */
  autoFetchAll?: boolean;
  dedupe?: (item: T) => string;
  /** Override the app QueryClient retry policy (one retry by default). */
  retry?: number | boolean | typeof untilFree;
  /** Request timeout in ms (default 60 000). Set lower for interactive queries. */
  timeoutMs?: number;
  /** Reads the whole list from SoundCloud itself, for as long as the server has not read it. */
  site?: () => Promise<T[]>;
}

type PagedQueryResult<T> = UseInfiniteQueryResult<
  InfiniteData<PagedResponse<T>, number>,
  DefaultError
> & {
  items: T[];
  /** The server has not read the list from SoundCloud to its end yet. */
  partial: boolean;
  /** Set while something may be missing: the server is late, and SoundCloud itself was not read either. */
  late: Late | null;
};

// A partial failure marks the cache stale. Mount/reconnect must not replace the
// failed next-page state with a background refetch just before the user can retry.
function canAutoRefreshPages({ state }: { state: Pick<QueryState, 'status' | 'fetchMeta'> }) {
  return state.status !== 'error' || state.fetchMeta?.fetchMore?.direction !== 'forward';
}

/** For this long an empty list that the server is still reading is shown as one that loads. */
const FIRST_READ_MS = 90_000;

/**
 * The server answers with what it has while it reads the list from SoundCloud anew. It is asked for
 * one item from time to time, and once that says something new, for the list again.
 */
function useListWait(
  queryKey: QueryKey,
  url: string,
  list: { sync: ListSync | null | undefined; readAt: number; reload: () => unknown },
) {
  const qc = useQueryClient();
  const { sync, readAt, reload } = list;
  const coming = isListComing(sync);
  const waitKey = ['list-wait', ...queryKey, sync];
  const { data, dataUpdatedAt, errorUpdatedAt, isFetching } = useQuery({
    queryKey: waitKey,
    queryFn: async ({ signal }) =>
      (await api<PagedResponse<unknown>>(url, { signal, silent: true })).sync ?? null,
    initialData: sync,
    initialDataUpdatedAt: readAt,
    enabled: coming,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchInterval: ({ state }) => listPause(state.dataUpdateCount + state.errorUpdateCount, sync),
  });
  const moved = coming && !!sync && dataUpdatedAt > readAt && hasListMoved(data ?? null, sync);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (moved) void reloadRef.current();
  }, [moved]);
  const asked = qc.getQueryState(waitKey);
  return {
    partial: isListPartial(sync),
    waited: Math.max(dataUpdatedAt, errorUpdatedAt) - readAt,
    stopped: !!asked && listPause(asked.dataUpdateCount + asked.errorUpdateCount, sync) === false,
    asking: isFetching,
    /** Asks now, and then from the shortest pause again. */
    ask: () => void qc.resetQueries({ queryKey: waitKey, exact: true }),
  };
}

/**
 * Унифицированный page-based useInfiniteQuery helper. Бэк отдаёт
 * { collection, page, page_size, has_more } — этого достаточно для пагинации.
 */
function usePagedQuery<T>(opts: PagedQueryOptions<T>): PagedQueryResult<T> {
  const limit = opts.limit ?? 30;
  const query = useInfiniteQuery<
    PagedResponse<T>,
    DefaultError,
    InfiniteData<PagedResponse<T>, number>,
    QueryKey,
    number
  >({
    queryKey: opts.queryKey,
    queryFn: ({ pageParam, signal }) =>
      api<PagedResponse<T>>(opts.url(pageParam, limit), { signal }, opts.timeoutMs),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    staleTime: opts.staleTime,
    gcTime: opts.gcTime ?? INFINITE_GC_MS,
    maxPages: opts.maxPages,
    enabled: opts.enabled,
    ...(opts.retry === undefined ? {} : { retry: opts.retry }),
    ...(opts.autoFetchAll
      ? { refetchOnMount: canAutoRefreshPages, refetchOnReconnect: canAutoRefreshPages }
      : {}),
  });

  const { fetchNextPage, fetchStatus, hasNextPage, isFetchNextPageError } = query;
  useEffect(() => {
    // Successful pages can advance; a terminal next-page failure cannot. Multiple
    // consumers (e.g. Home and Sidebar) must share, not cancel/restart, the same fetch.
    if (opts.autoFetchAll && hasNextPage && fetchStatus === 'idle' && !isFetchNextPageError) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [opts.autoFetchAll, hasNextPage, fetchStatus, isFetchNextPageError, fetchNextPage]);

  // Stabilize dedupe function reference with a ref so the useMemo below only
  // recomputes when query.data actually changes — not on every render where the
  // caller passes an inline arrow function (which creates a new identity each time).
  const dedupeRef = useRef(opts.dedupe);
  dedupeRef.current = opts.dedupe;

  const items = useMemo(() => {
    const flat = flattenCollectionPages(query.data?.pages);
    return dedupeRef.current ? dedupeByKey(flat, dedupeRef.current) : flat;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data]);

  const sync = query.data?.pages[0]?.sync;
  const { partial, waited, stopped, asking, ask } = useListWait(opts.queryKey, opts.url(0, 1), {
    sync,
    readAt: query.dataUpdatedAt,
    reload: () => !isFetchNextPageError && query.refetch({ cancelRefetch: false }),
  });
  const pastServer = !!opts.site && partial && !sync?.pendingOperations;
  const site = useQuery({
    queryKey: [...opts.queryKey, 'site'],
    queryFn: async () => ({ pages: [{ collection: await opts.site!() }] }),
    enabled: pastServer,
    staleTime: opts.staleTime,
    gcTime: opts.gcTime ?? INFINITE_GC_MS,
    // Where the site is blocked, every page that opens would wait for it again.
    retry: false,
    retryOnMount: false,
  });
  const fromSite = pastServer ? site.data?.pages[0].collection : undefined;
  const firstRead = partial && items.length === 0 && waited < FIRST_READ_MS;

  return {
    ...query,
    items: fromSite ?? items,
    partial,
    late:
      partial && !fromSite
        ? {
            stopped,
            asking: asking || site.isFetching,
            ask: () => {
              ask();
              if (pastServer) void site.refetch();
            },
          }
        : null,
    hasNextPage: query.hasNextPage && !fromSite,
    isLoading: query.isLoading || (firstRead && !fromSite),
  } as PagedQueryResult<T>;
}

/** Own lists that everybody sees on the profile; those of other people can be far too long. */
function useOwnSite<T extends { urn: string }>(list: SiteList, userUrn: string | undefined) {
  const owner = useAuthStore((s) => s.ownerUrn);
  if (!owner || owner !== userUrn) return undefined;
  return async () => {
    const items = await readSiteList<T>(list, owner);
    if (items.length === 0) throw new Error('A closed profile looks empty too');
    return items;
  };
}

/** The server has turned the request away more than once and is being asked again. */
const askedAgain = (query: { failureCount: number; failureReason: unknown }) =>
  query.failureCount > 1 && isBusy(query.failureReason);

/**
 * A list of the listener's own. The server can be busy for minutes: it is asked until it answers, and
 * the copy on the device stands in for the pages that have not come yet. The list is also read from
 * SoundCloud itself, where it opens, and what the server does not have is added.
 */
function useOwnList<T extends { urn: string }>(
  list: SiteList,
  path: string,
  key: string[],
  copy: KeptCopy<T>,
  opts: Pick<PagedQueryOptions<T>, 'staleTime' | 'autoFetchAll'> & { limit: number },
) {
  const revision = useSyncExternalStore(subscribeSession, getSessionRevision);
  const owner = useAuthStore((s) => s.ownerUrn);
  const queryKey = [...key, revision];
  const query = usePagedQuery<T>({
    ...opts,
    queryKey,
    url: (page, limit) => pagedUrl(path, page, limit),
    retry: untilFree,
  });
  const loaded = query.items;
  const ended = !!query.data && !query.hasNextPage;
  const whole = ended && !query.partial;
  // The two below are under the key of the list and in its shape: a like that is taken back leaves
  // them too.
  const { data: kept, isFetched: keptRead } = useQuery({
    queryKey: [...queryKey, 'kept', owner],
    queryFn: async () => {
      const { items, onlySite } = await copy.read();
      return { pages: [{ collection: items }], onlySite };
    },
    enabled: !!owner,
    staleTime: Number.POSITIVE_INFINITY,
    networkMode: 'always',
  });
  const site = useQuery({
    queryKey: [...queryKey, 'site', owner],
    queryFn: async () => ({ pages: [{ collection: await readSiteList<T>(list, owner!) }] }),
    enabled: !!owner,
    staleTime: opts.staleTime,
    // Where the site is blocked, every page that opens would wait for it again.
    retry: false,
    retryOnMount: false,
  });
  const { items, onlySite } = useMemo(() => {
    const fromSite = flattenCollectionPages(site.data?.pages);
    return joinOwnList({
      server: loaded,
      whole,
      site: fromSite.length > 0 ? fromSite : null,
      kept: flattenCollectionPages(kept?.pages),
      onlySite: kept?.onlySite ?? [],
      serverLeads: list === 'likes',
    });
  }, [loaded, kept, whole, site.data, list]);

  // A load that failed or goes on must not replace a whole copy. What the server has not read to
  // the end yet may: nothing of the copy is dropped then.
  const settled = ended && query.isSuccess && !query.isFetching && keptRead;
  useEffect(() => {
    if (owner && settled && revision === getSessionRevision()) copy.write(items, onlySite);
  }, [owner, settled, revision, copy, items, onlySite]);

  const empty = items.length === 0;
  return {
    ...query,
    items,
    complete: settled && whole,
    /** Every item is known: the server gave them all, or the copy has them. */
    full: whole || items.length > loaded.length,
    // SoundCloud shows everybody all of a list but the private playlists: only those still wait.
    late:
      site.data?.pages[0].collection.length && list !== 'playlists'
        ? null
        : query.late && {
            ...query.late,
            ask: () => {
              query.late?.ask();
              if (site.isError) void site.refetch();
            },
          },
    busy: askedAgain(query),
    isLoading: query.isLoading && empty,
    isPending: query.isPending && empty,
    site,
  };
}

function pagedUrl(base: string, page: number, limit: number, extra?: string): string {
  const sep = base.includes('?') ? '&' : '?';
  const params = `limit=${limit}&page=${page}${extra ? `&${extra}` : ''}`;
  return `${base}${sep}${params}`;
}

/* ── History ───────────────────────────────────────────────────── */

export interface HistoryEntry {
  id: string;
  scTrackId: string;
  title: string;
  artistName: string;
  artistUrn: string | null;
  artworkUrl: string | null;
  duration: number;
  playedAt: string;
}

export function useHistory(limit = 50) {
  const query = useInfiniteQuery({
    queryKey: ['history'],
    queryFn: async ({ pageParam = 0 }) => {
      const raw = await api<{ collection: HistoryEntry[]; total: number }>(
        `/history?limit=${limit}&offset=${pageParam}`,
      );
      return raw;
    },
    initialPageParam: 0,
    gcTime: INFINITE_GC_MS,
    maxPages: 8,
    getNextPageParam: (last, _all, lastOffset) => {
      const nextOffset = (lastOffset as number) + limit;
      return nextOffset < last.total ? nextOffset : undefined;
    },
    retry: untilFree,
    // Was staleTime:0 — caused a background refetch on every navigation to History.
    // 30s window means re-visiting within half a minute reuses cached data.
    staleTime: 30_000,
  });

  const entries = useMemo(() => flattenCollectionPages(query.data?.pages), [query.data]);

  return { entries, ...query, busy: askedAgain(query) };
}

/* ── Featured ─────────────────────────────────────────────────── */

/* ── Batch track hydration ─────────────────────────────────────── */

/**
 * Background-fetches full track objects for tracks missing publisher_metadata
 * and patches all related query-cache entries with the fresh data.
 *
 * SoundCloud feed/stream endpoints often return partial track objects that lack
 * publisher_metadata.artist (and therefore show the uploader channel name instead
 * of the real artist). Fetching /tracks?ids=... returns full objects with all fields.
 *
 * Note: feed returns publisher_metadata: null (not undefined) for tracks without it,
 * so we check !publisher_metadata?.artist rather than === undefined.
 */

/** Module-level set: URNs already submitted for hydration. Prevents re-hydration loops. */
const _hydratedUrns = new Set<string>();

export function useBatchTrackHydration(tracks: Track[]) {
  const qc = useQueryClient();
  // The dependency is the URN list, not the array identity. Building the string once
  // per `tracks` reference (instead of on every render) keeps re-renders O(1).
  const urnsKey = useMemo(() => tracks.map((t) => t.urn).join(','), [tracks]);
  const needsHydration = useMemo(
    () =>
      tracks.filter(
        (t) =>
          !_hydratedUrns.has(t.urn) &&
          !t.publisher_metadata?.artist &&
          !t.enrichment?.primary_artist?.name,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [urnsKey],
  );

  useEffect(() => {
    if (needsHydration.length === 0) return;

    const BATCH = 50;
    let cancelled = false;

    const run = async () => {
      for (let i = 0; i < needsHydration.length; i += BATCH) {
        if (cancelled) break;
        const batch = needsHydration.slice(i, i + BATCH);
        // Mark immediately — prevents parallel duplicate requests
        for (const t of batch) _hydratedUrns.add(t.urn);
        try {
          const fresh = await tracksByUrn(batch.map((t) => t.urn));
          if (cancelled) break;
          // Build a lookup map for O(1) access
          const byUrn = new Map<string, Track>(fresh.map((t) => [t.urn, t]));

          // Patch every cached page that references these tracks
          const patchTrack = (old: Track): Track => {
            const f = byUrn.get(old.urn);
            return f ? { ...old, ...f, user: old.user } : old;
          };

          // Patch feed pages
          qc.setQueriesData<InfiniteData<PagedResponse<FeedItem>, number>>(
            { queryKey: ['feed'] },
            (data) => {
              if (!data) return data;
              return {
                ...data,
                pages: data.pages.map((page) => ({
                  ...page,
                  collection: page.collection.map((item) =>
                    item.origin?.urn && byUrn.has(item.origin.urn)
                      ? { ...item, origin: patchTrack(item.origin as Track) as FeedOrigin }
                      : item,
                  ),
                })),
              };
            },
          );

          // Patch any paged Track lists (likes, following, recommended, etc.)
          qc.setQueriesData<InfiniteData<PagedResponse<Track>, number>>(
            { predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] !== 'feed' },
            (data) => {
              // Most of what is cached is not a list of pages.
              if (!data?.pages) return data;
              return {
                ...data,
                pages: data.pages.map((page) =>
                  page.collection ? { ...page, collection: page.collection.map(patchTrack) } : page,
                ),
              };
            },
          );
          // Also update the player store — currentTrack and queue are separate
          // from React Query and won't reflect the patched metadata otherwise.
          const playerStore = usePlayerStore.getState();
          for (const freshTrack of fresh) {
            playerStore.replaceTrackMetadata(freshTrack);
          }
        } catch {
          // On failure, remove from set so these tracks can be retried later
          for (const t of batch) _hydratedUrns.delete(t.urn);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [needsHydration, qc]);
}

/**
 * Hydrates the currently-playing track in the player store if it lacks
 * publisher_metadata.artist. Runs a single /tracks?ids= request and calls
 * replaceTrackMetadata so the artist name updates everywhere instantly.
 *
 * This covers tracks played from pages that don't call useBatchTrackHydration
 * (SoundWave, playlist pages, album pages, queue, etc.).
 */
export function useCurrentTrackHydration() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  useEffect(() => {
    if (!currentTrack) return;
    if (currentTrack.publisher_metadata?.artist || currentTrack.enrichment?.primary_artist?.name)
      return;
    if (_hydratedUrns.has(currentTrack.urn)) return;

    _hydratedUrns.add(currentTrack.urn);
    tracksByUrn([currentTrack.urn])
      .then(([fresh]) => {
        if (fresh) usePlayerStore.getState().replaceTrackMetadata(fresh);
      })
      .catch(() => {
        _hydratedUrns.delete(currentTrack.urn);
      });
  }, [currentTrack?.urn]);
}

/* ── Liked tracks ──────────────────────────────────────────────── */

/**
 * Every liked track, newest first. All pages are fetched right away in the background, so shuffle
 * covers the whole list and scrolling never waits. Every screen shares this one request.
 */
export function useLikedTracks() {
  const query = useOwnList('likes', '/me/likes/tracks', ['me', 'likes', 'tracks'], keptLikes, {
    limit: 200,
    staleTime: SHORT_CACHE_MS,
    autoFetchAll: true,
  });
  const { items, complete } = query;
  const unsent = useUnsentLikes();
  const tracks = useMemo(() => withUnsent(items, unsent), [items, unsent]);

  useEffect(() => {
    if (tracks.length > 0 || complete) initLikedUrns(tracks, complete);
  }, [tracks, complete]);

  // Likes change in other apps too: coming back to the window re-reads a stale list.
  // Every screen with likes hears of it, so a load that has begun goes on: a new one in its place
  // starts from the first page, and a long list never came to its end.
  const { refetch, isStale, isFetchNextPageError } = query;
  const { refetch: refetchSite, isStale: isSiteStale } = query.site;
  useEffect(() => {
    const onFocus = () => {
      if (isStale && !isFetchNextPageError) void refetch({ cancelRefetch: false });
      if (isSiteStale) void refetchSite({ cancelRefetch: false });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [isStale, isFetchNextPageError, refetch, isSiteStale, refetchSite]);

  return { tracks, ...query };
}

/**
 * Fetch ALL liked tracks. Page-based pagination; callers share a fetch that is under way, and the
 * next one asks anew. While the server has not read the list to its end, the copy on the device
 * stands in for the rest. Optional onPage callback fires per page during the fetch.
 *
 * Fixes:
 * - Hard page cap (MAX_PAGES=50) prevents an infinite loop if `has_more` is always true
 * - Backoff on failure: retry with exponential delay instead of immediately nulling the
 *   shared promise, which would cause a retry storm on every caller
 */
const ALL_LIKES_MAX_PAGES = 50;
let bulkGeneration = 0;
let _allLikesPromise: Promise<Track[]> | null = null;
let _allLikesRetryAt = 0; // wall-clock ms — don't retry before this
let _allLikesFailCount = 0;

export function fetchAllLikedTracks(
  pageSize = 200,
  onPage?: (tracks: Track[]) => void,
): Promise<Track[]> {
  if (!onPage) {
    if (_allLikesPromise) return _allLikesPromise;
    if (Date.now() < _allLikesRetryAt) {
      return Promise.reject(new Error('Liked tracks fetch cooling down'));
    }
  }

  const generation = bulkGeneration;
  function checkScope() {
    if (generation !== bulkGeneration)
      throw new DOMException('Likes request superseded', 'AbortError');
  }
  const promise = (async () => {
    const all: Track[] = [];
    let ended = false;
    let partial = false;
    for (let page = 0; page < ALL_LIKES_MAX_PAGES && !ended; page++) {
      checkScope();
      const data = await api<TrackPage>(pagedUrl('/me/likes/tracks', page, pageSize));
      checkScope();
      for (const t of data.collection) all.push(t);
      void rememberTracks(data.collection);
      onPage?.(data.collection);
      partial ||= isListPartial(data.sync);
      ended = !data.has_more;
    }
    checkScope();
    _allLikesFailCount = 0;
    _allLikesRetryAt = 0;
    const kept = await keptLikes.read();
    checkScope();
    const { items, onlySite } = joinOwnList({
      server: all,
      whole: ended && !partial,
      site: null,
      kept: kept.items,
      onlySite: kept.onlySite,
    });
    keptLikes.write(items, onlySite);
    return withUnsent(items, unsentLikes());
  })();

  if (!onPage) {
    _allLikesPromise = promise;
    const forget = () => {
      if (_allLikesPromise === promise) _allLikesPromise = null;
    };
    promise.then(forget, () => {
      if (_allLikesPromise !== promise) return;
      // Exponential backoff: don't allow a retry for at least 30s after failure,
      // doubling up to 5min. This prevents a retry storm when the network is down.
      const backoffMs = Math.min(30_000 * 2 ** Math.min(_allLikesFailCount++, 4), 300_000);
      _allLikesRetryAt = Date.now() + backoffMs;
      forget();
    });
  }

  return promise;
}

export function invalidateAllLikesCache() {
  bulkGeneration++;
  _allLikesPromise = null;
  _allLikesRetryAt = 0;
  _allLikesFailCount = 0;
}

subscribeSession(invalidateAllLikesCache);

/* ── Fresh from followed artists ───────────────────────────────── */

export function useFollowingTracks(limit = 20) {
  const query = useQuery({
    queryKey: ['me', 'followings', 'tracks', limit],
    queryFn: () => api<TrackPage>(`/me/followings/tracks?limit=${limit}&page=0`),
    retry: untilFree,
    staleTime: SHORT_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });

  useEffect(() => {
    const tracks = query.data?.collection;
    if (tracks?.length) void rememberFollowingTracks(tracks);
  }, [query.data]);

  return query;
}

/* ── Track Comments (infinite) ─────────────────────────────────── */

export function useTrackComments(trackUrn: string | undefined) {
  const query = usePagedQuery<Comment>({
    queryKey: ['track', trackUrn, 'comments'],
    url: (page, limit) =>
      pagedUrl(`/tracks/${encodeURIComponent(trackUrn!)}/comments`, page, limit),
    limit: 20,
    staleTime: SHORT_CACHE_MS,
    maxPages: 6,
    enabled: !!trackUrn,
  });

  return { comments: query.items, ...query };
}

/* ── Post Comment ─────────────────────────────────────────────── */

export function usePostComment(trackUrn: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, timestamp }: { body: string; timestamp?: number }) => {
      return api<Comment>(`/tracks/${encodeURIComponent(trackUrn!)}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          comment: { body, timestamp: timestamp ?? 0 },
        }),
      });
    },
    onSuccess: () => {
      qc.refetchQueries({ queryKey: ['track', trackUrn, 'comments'] });
      qc.refetchQueries({ queryKey: ['track', trackUrn], exact: true });
    },
  });
}

/* ── Related Tracks ───────────────────────────────────────────── */

export function useRelatedTracks(trackUrn: string | undefined, limit = 10) {
  return useQuery({
    queryKey: ['track', trackUrn, 'related', limit],
    queryFn: () =>
      api<TrackPage>(`/tracks/${encodeURIComponent(trackUrn!)}/related?limit=${limit}&page=0`),
    enabled: !!trackUrn,
    staleTime: SHORT_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

/* ── Track Favoriters ─────────────────────────────────────────── */

export function useTrackFavoriters(trackUrn: string | undefined, limit = 12) {
  return useQuery({
    queryKey: ['track', trackUrn, 'favoriters', limit],
    queryFn: () =>
      api<PagedResponse<SCUser>>(
        `/tracks/${encodeURIComponent(trackUrn!)}/favoriters?limit=${limit}&page=0`,
      ),
    enabled: !!trackUrn,
    staleTime: SHORT_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

/* ── Playlist Detail ──────────────────────────────────────────── */

export function usePlaylist(playlistUrn: string | undefined) {
  return useQuery({
    queryKey: ['playlist', playlistUrn],
    queryFn: () => api<Playlist>(`/playlists/${encodeURIComponent(playlistUrn!)}`),
    enabled: !!playlistUrn,
    staleTime: MEDIUM_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

/* ── Playlist Tracks ──────────────────────────────────────────── */

/**
 * Cover for a playlist: its own artwork, else the first track's. Playlist lists don't
 * include tracks, so the first one is fetched with one tiny request (cached for long).
 */
export function usePlaylistCover(
  playlistUrn: string | undefined,
  artwork: string | null | undefined,
): string | null {
  const { data } = useQuery({
    queryKey: ['playlist-cover', playlistUrn],
    enabled: !artwork && !!playlistUrn,
    staleTime: 30 * 60_000,
    gcTime: INFINITE_GC_MS,
    queryFn: async () => {
      const res = await api<PagedResponse<Track>>(
        pagedUrl(`/playlists/${encodeURIComponent(playlistUrn!)}/tracks`, 0, 1),
        { silent: true },
      );
      return res.collection?.[0]?.artwork_url ?? null;
    },
  });
  return artwork ?? data ?? null;
}

const playlistSite = (urn: string | undefined) =>
  urn && isPlaylistUrn(urn)
    ? async () => tracksByUrn(await readSitePlaylist(urn), true)
    : undefined;

export function usePlaylistTracks(playlistUrn: string | undefined) {
  const query = usePagedQuery<Track>({
    queryKey: ['playlist', playlistUrn, 'tracks'],
    url: (page, limit) =>
      pagedUrl(`/playlists/${encodeURIComponent(playlistUrn!)}/tracks`, page, limit),
    limit: 200,
    staleTime: MEDIUM_CACHE_MS,
    enabled: !!playlistUrn,
    autoFetchAll: true,
    site: playlistSite(playlistUrn),
  });

  return { tracks: query.items, ...query };
}

/* ── User Profile ─────────────────────────────────────────────── */

export function useUser(userUrn: string | undefined) {
  return useQuery({
    queryKey: ['user', userUrn],
    queryFn: () => api<UserProfile>(`/users/${encodeURIComponent(userUrn!)}`),
    enabled: !!userUrn,
    staleTime: MEDIUM_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

export function useUserTracks(userUrn: string | undefined) {
  const query = usePagedQuery<Track>({
    queryKey: ['user', userUrn, 'tracks'],
    url: (page, limit) =>
      pagedUrl(
        `/users/${encodeURIComponent(userUrn!)}/tracks`,
        page,
        limit,
        'access=playable,preview,blocked',
      ),
    limit: 30,
    staleTime: SHORT_CACHE_MS,
    maxPages: 8,
    enabled: !!userUrn,
    dedupe: (t) => t.urn,
  });

  return { tracks: query.items, ...query };
}

export function useUserPopularTracks(userUrn: string | undefined) {
  return useQuery({
    queryKey: ['user', userUrn, 'tracks', 'popular'],
    queryFn: async ({ signal }) => {
      const all: Track[] = [];
      const pageSize = 50;
      // Hard cap at 10 pages (500 tracks) — prevents unbounded sequential API loop
      // for prolific artists. Pass signal so navigation cancels in-flight requests.
      const MAX_PAGES = 10;
      for (let page = 0; page < MAX_PAGES; page++) {
        if (signal?.aborted) break;
        const data = await api<TrackPage>(
          pagedUrl(
            `/users/${encodeURIComponent(userUrn!)}/tracks`,
            page,
            pageSize,
            'access=playable,preview,blocked',
          ),
          { signal }, // pass AbortSignal so navigation cancels in-flight requests
          10_000, // 10s per-page timeout instead of the 60s default
        );
        for (const t of data.collection) all.push(t);
        if (!data.has_more) break;
      }
      all.sort((a, b) => (b.playback_count ?? 0) - (a.playback_count ?? 0));
      return all;
    },
    enabled: !!userUrn,
    staleTime: SHORT_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

export function useUserPlaylists(userUrn: string | undefined) {
  const query = usePagedQuery<Playlist>({
    queryKey: ['user', userUrn, 'playlists'],
    url: (page, limit) => pagedUrl(`/users/${encodeURIComponent(userUrn!)}/playlists`, page, limit),
    site: useOwnSite<Playlist>('playlists', userUrn),
    limit: 30,
    staleTime: SHORT_CACHE_MS,
    maxPages: 8,
    enabled: !!userUrn,
    dedupe: (p) => p.urn,
  });

  return { playlists: query.items, ...query };
}

export function useUserLikedTracks(userUrn: string | undefined) {
  const query = usePagedQuery<Track>({
    queryKey: ['user', userUrn, 'likes', 'tracks'],
    url: (page, limit) =>
      pagedUrl(
        `/users/${encodeURIComponent(userUrn!)}/likes/tracks`,
        page,
        limit,
        'access=playable,preview,blocked',
      ),
    site: useOwnSite<Track>('likes', userUrn),
    limit: 30,
    staleTime: SHORT_CACHE_MS,
    maxPages: 8,
    enabled: !!userUrn,
    dedupe: (t) => t.urn,
  });

  return { tracks: query.items, ...query };
}

export function useUserFollowings(userUrn: string | undefined) {
  const query = usePagedQuery<SCUser>({
    queryKey: ['user', userUrn, 'followings'],
    url: (page, limit) =>
      pagedUrl(`/users/${encodeURIComponent(userUrn!)}/followings`, page, limit),
    site: useOwnSite<SCUser>('followings', userUrn),
    limit: 30,
    staleTime: SHORT_CACHE_MS,
    maxPages: 8,
    enabled: !!userUrn,
    dedupe: (u) => u.urn,
  });

  return { users: query.items, ...query };
}

export function useUserFollowers(userUrn: string | undefined) {
  const query = usePagedQuery<SCUser>({
    queryKey: ['user', userUrn, 'followers'],
    url: (page, limit) => pagedUrl(`/users/${encodeURIComponent(userUrn!)}/followers`, page, limit),
    limit: 30,
    staleTime: SHORT_CACHE_MS,
    maxPages: 8,
    enabled: !!userUrn,
    dedupe: (u) => u.urn,
  });

  return { users: query.items, ...query };
}

export function useUserWebProfiles(userUrn: string | undefined) {
  return useQuery({
    queryKey: ['user', userUrn, 'web-profiles'],
    queryFn: () => api<WebProfile[]>(`/users/${encodeURIComponent(userUrn!)}/web-profiles`),
    enabled: !!userUrn,
    staleTime: MEDIUM_CACHE_MS,
    gcTime: INFINITE_GC_MS,
  });
}

/* ── My Library ────────────────────────────────────────────────── */

const FOLLOWINGS_COPY = keptList<SCUser>('followings');
const LIKED_PLAYLISTS_COPY = keptList<Playlist>('liked-playlists');
const PLAYLISTS_COPY = keptList<Playlist>('playlists');

export function useMyFollowings() {
  const query = useOwnList('followings', '/me/followings', ['me', 'followings'], FOLLOWINGS_COPY, {
    limit: 50,
  });
  return { users: query.items, ...query };
}

export function useMyLikedPlaylists() {
  const query = useOwnList(
    'liked-playlists',
    '/me/likes/playlists',
    ['me', 'likes', 'playlists'],
    LIKED_PLAYLISTS_COPY,
    { limit: 50 },
  );
  return { playlists: query.items, ...query };
}

export function useMyPlaylists() {
  const query = useOwnList('playlists', '/me/playlists', ['me', 'playlists'], PLAYLISTS_COPY, {
    limit: 50,
  });
  return { playlists: query.items, ...query };
}

/* ── Playlist Mutations ────────────────────────────────────────── */

/** Saves the order and the removals made on the page: `base` is the list it showed. */
export function useUpdatePlaylistTracks(playlistUrn: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: ({ base, mine }: { base: string[]; mine: string[] }) =>
      saveOwnedOrder(playlistUrn!, base, mine),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['playlist', playlistUrn] });
      qc.invalidateQueries({ queryKey: ['me', 'playlists'] });
    },
  });
}

/** Every track of an own playlist, also those that cannot be played here. */
export function useWholePlaylist(playlistUrn: string) {
  return usePagedQuery<Track>({
    queryKey: ['playlist', playlistUrn, 'whole'],
    url: (page, limit) =>
      pagedUrl(
        `/playlists/${encodeURIComponent(playlistUrn)}/tracks`,
        page,
        limit,
        'access=playable,preview,blocked',
      ),
    limit: 200,
    // An editor starts from what SoundCloud has at this moment.
    staleTime: 0,
    gcTime: 0,
    autoFetchAll: true,
    site: playlistSite(playlistUrn),
  });
}

/** How long SoundCloud may take to show a new cover. */
const COVER_CHECKS_MS = [4_000, 12_000, 30_000, 60_000];

export function useSavePlaylist(playlistUrn: string) {
  const qc = useQueryClient();
  const { settle } = usePlaylistDraftStore.getState();
  return useMutation({
    retry: false,
    mutationFn: ({ from, to }: { from: PlaylistDraft; to: PlaylistDraft }) =>
      savePlaylist(playlistUrn, from, to, (part) => settle(playlistUrn, part)),
    onSuccess: (_, { from, to }) => {
      const key = ['playlist', playlistUrn];
      const old = qc.getQueryData<Playlist>(key);
      qc.setQueryData<Playlist>(
        key,
        (it) =>
          it && {
            ...it,
            title: to.title,
            description: to.description,
            sharing: to.sharing,
            // While the songs are not read yet, the draft does not know how many there are.
            track_count: to.places === from.places ? it.track_count : to.places.length,
            artwork_url: to.cover ?? it.artwork_url,
          },
      );
      void qc.invalidateQueries({ queryKey: [...key, 'tracks'] });
      const refresh = () => {
        void qc.invalidateQueries({ queryKey: key, exact: true });
        void qc.invalidateQueries({ queryKey: ['me', 'playlists'] });
      };
      if (!to.cover) {
        refresh();
        return;
      }
      // The picture that was sent stays on the page until SoundCloud has its own copy of it.
      const check = async (left: number[]) => {
        const fresh = await api<Playlist>(`/playlists/${encodeURIComponent(playlistUrn)}`, {
          silent: true,
        }).catch(() => null);
        if (fresh && fresh.artwork_url !== old?.artwork_url) refresh();
        else if (left.length) setTimeout(check, left[0], left.slice(1));
      };
      setTimeout(check, COVER_CHECKS_MS[0], COVER_CHECKS_MS.slice(1));
    },
  });
}

export function useAddToPlaylist() {
  const qc = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: ({ playlistUrn, newTrackUrns }: { playlistUrn: string; newTrackUrns: string[] }) =>
      appendToOwnedPlaylist(playlistUrn, newTrackUrns),
    onSuccess: (outcome, vars) => {
      if (outcome !== 'added') return;
      qc.invalidateQueries({ queryKey: ['playlist', vars.playlistUrn] });
      qc.invalidateQueries({ queryKey: ['playlist', vars.playlistUrn, 'tracks'] });
      qc.invalidateQueries({ queryKey: ['me', 'playlists'] });
    },
  });
}

/** When to look whether SoundCloud has made a new playlist. */
const MADE_CHECKS_MS = [5_000, 20_000, 60_000];

/** Returns null while SoundCloud is still making the playlist: nothing can be done with it until then. */
export function useCreatePlaylist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      title: string;
      sharing?: 'public' | 'private';
      trackUrns?: string[];
    }) => {
      const made = await api<Playlist | null>('/playlists', {
        method: 'POST',
        body: JSON.stringify({
          playlist: {
            title: params.title,
            sharing: params.sharing ?? 'public',
            ...(params.trackUrns?.length
              ? { tracks: params.trackUrns.map((urn) => ({ urn })) }
              : {}),
          },
        }),
      });
      return made?.urn && isPlaylistUrn(made.urn) ? made : null;
    },
    onSuccess: (made) => {
      const reread = () => qc.invalidateQueries({ queryKey: ['me', 'playlists'] });
      void reread();
      // Its page opens at once; the server may be a moment behind.
      if (made?.title) qc.setQueryData(['playlist', made.urn], made);
      if (!made) for (const ms of MADE_CHECKS_MS) setTimeout(reread, ms);
    },
  });
}

export function useDeletePlaylist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (playlistUrn: string) =>
      api(`/playlists/${encodeURIComponent(playlistUrn)}`, { method: 'DELETE' }),
    onSuccess: (_, playlistUrn) => {
      noteTakenBack('playlists', playlistUrn, true);
      qc.invalidateQueries({ queryKey: ['me', 'playlists'] });
    },
  });
}

/* ── Search ────────────────────────────────────────────────────── */

export function useSearchTracks(q: string) {
  const query = usePagedQuery<Track>({
    queryKey: ['search', 'tracks', q],
    url: (page, limit) => pagedUrl('/tracks', page, limit, `q=${encodeURIComponent(q)}`),
    limit: 20,
    staleTime: SHORT_CACHE_MS,
    maxPages: 5,
    enabled: !!q.trim(),
    dedupe: (t) => t.urn,
    retry: 1,
    timeoutMs: 10_000,
  });

  return { tracks: query.items, ...query };
}

export function useSearchPlaylists(q: string) {
  const query = usePagedQuery<Playlist>({
    queryKey: ['search', 'playlists', q],
    url: (page, limit) => pagedUrl('/playlists', page, limit, `q=${encodeURIComponent(q)}`),
    limit: 20,
    staleTime: SHORT_CACHE_MS,
    maxPages: 5,
    enabled: !!q.trim(),
    dedupe: (p) => p.urn,
    retry: 2,
    timeoutMs: 12_000,
  });

  return { playlists: query.items, ...query };
}

export function useSearchUsers(q: string) {
  const query = usePagedQuery<SCUser>({
    queryKey: ['search', 'users', q],
    url: (page, limit) => pagedUrl('/users', page, limit, `q=${encodeURIComponent(q)}`),
    limit: 20,
    staleTime: SHORT_CACHE_MS,
    maxPages: 5,
    enabled: !!q.trim(),
    dedupe: (u) => u.urn,
    retry: 1,
    timeoutMs: 10_000,
  });

  return { users: query.items, ...query };
}

/* ── Fallback / Seed Tracks ────────────────────────────────────── */

/* ── Discover ──────────────────────────────────────────────────── */

type RelatedPool = Map<string, { count: number; track: Track }>;

function sampleTrackUrns(tracks: Track[], limit: number): string[] {
  if (tracks.length <= limit) {
    return tracks.map((track) => track.urn);
  }

  const sample = tracks.slice(0, limit);
  for (let i = limit; i < tracks.length; i++) {
    const swapIndex = Math.floor(Math.random() * (i + 1));
    if (swapIndex < limit) {
      sample[swapIndex] = tracks[i];
    }
  }

  return sample.map((track) => track.urn);
}

/**
 * Shared pool: fetches related tracks for up to 30 random liked tracks,
 * counts frequency of each related track. Used by both Recommended and Discover.
 */
export function useRelatedPool(likedTracks: Track[]) {
  // Stable seed — compute once when liked tracks first arrive, don't recompute on likes.
  // 5 seeds: enough diversity, fast enough (all run in parallel = ~1 round-trip).
  const seedRef = useRef<string[]>([]);
  if (seedRef.current.length === 0 && likedTracks.length > 0) {
    // 3 seeds: enough diversity, 2 fewer requests than 5 (less rate-limit pressure).
    seedRef.current = sampleTrackUrns(likedTracks, 3);
  }
  const seedUrns = seedRef.current;

  const likedUrns = useMemo(() => new Set(likedTracks.map((t) => t.urn)), [likedTracks]);

  return useQuery({
    queryKey: ['discover', 'related-pool', seedUrns],
    queryFn: async () => {
      // All requests fire in parallel — latency = 1 round-trip instead of 3 sequential batches.
      // silent: true suppresses 429 toasts — this is a fallback pool, missing it is fine.
      const results = await Promise.all(
        seedUrns.map((urn) => {
          // SoundCloud API v2 (Direct Mode) expects a numeric track ID, not a full URN.
          // URN format: "soundcloud:tracks:123456789" → extract "123456789"
          const trackId = urn.includes(':') ? (urn.split(':').pop() ?? urn) : urn;
          return api<TrackPage>(`/tracks/${encodeURIComponent(trackId)}/related?limit=20&page=0`, {
            silent: true,
          }).catch(
            () =>
              ({ collection: [] as Track[], page: 0, page_size: 20, has_more: false }) as TrackPage,
          );
        }),
      );

      const freq: RelatedPool = new Map();
      for (const res of results) {
        for (const track of res.collection) {
          if (likedUrns.has(track.urn)) continue;
          const entry = freq.get(track.urn);
          if (entry) entry.count++;
          else freq.set(track.urn, { count: 1, track });
        }
      }
      return freq;
    },
    enabled: seedUrns.length > 0,
    staleTime: 1000 * 60 * 15,
    gcTime: INFINITE_GC_MS,
  });
}

/** Top related tracks sorted by frequency — "Recommended For You"
 *  Artist-diversity cap: at most 2 tracks per artist to prevent one popular
 *  artist from dominating the entire recommendation shelf. */
export function useRecommendedTracks(pool: RelatedPool | undefined, limit = 40) {
  const blocked = useLibraryLocalStore((s) => s.blockedArtists);
  return useMemo(() => {
    if (!pool) return [];
    const sorted = [...pool.values()].sort((a, b) => b.count - a.count);
    const result: Track[] = [];
    const artistCount = new Map<string, number>();
    for (const { track } of sorted) {
      if (result.length >= limit) break;
      const key = track.user?.urn ?? track.user?.username ?? '';
      const n = key ? (artistCount.get(key) ?? 0) : 0;
      if (key && n >= 2) continue;
      if (isTrackBlocked(track, blocked)) continue;
      if (key) artistCount.set(key, n + 1);
      result.push(track);
    }
    return result;
  }, [pool, limit, blocked]);
}

/** Related tracks grouped by genre, sorted by frequency — "Discover" */
export function useDiscoverData(pool: RelatedPool | undefined, likedTracks: Track[]) {
  const genreRanking = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of likedTracks) {
      const g = t.genre?.trim().toLowerCase();
      if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [likedTracks]);

  const blocked = useLibraryLocalStore((s) => s.blockedArtists);
  return useMemo(() => {
    if (!pool) return [];

    const byGenre = new Map<string, { count: number; track: Track }[]>();
    for (const entry of pool.values()) {
      const g = entry.track.genre?.trim().toLowerCase();
      if (!g || isTrackBlocked(entry.track, blocked)) continue;
      const arr = byGenre.get(g);
      if (arr) arr.push(entry);
      else byGenre.set(g, [entry]);
    }

    for (const arr of byGenre.values()) {
      arr.sort((a, b) => b.count - a.count);
    }

    const result: { genre: string; tracks: Track[] }[] = [];
    for (const genre of genreRanking) {
      const entries = byGenre.get(genre);
      if (!entries || entries.length <= 3) continue;
      result.push({ genre, tracks: entries.map((e) => e.track) });
      if (result.length >= 7) break;
    }

    return result;
  }, [pool, genreRanking, blocked]);
}

/* ── Infinite scroll ───────────────────────────────────────────── */

/** Liquid Glass styling on/off (Settings → Interface). Off = classic flat look. */
export function useLiquidGlass() {
  return useSettingsStore((s) => s.panelStyle !== 'flat');
}

export function useInfiniteScroll(
  hasNextPage: boolean,
  isFetchingNextPage: boolean,
  fetchNextPage: () => void,
) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;

    const root = el.closest('main');

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          fetchNextPage();
        }
      },
      { root, rootMargin: '400px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return ref;
}
