import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { hydrateByIds, type RecommendResult } from '../../../lib/soundwave';
import { getArtistDisplay } from '../../../lib/track-display';
import { keepWave, lastWave } from '../../../lib/wave-shelf';
import type { Track } from '../../../stores/player';
import type { ClusterData, ClusterHydrated, ClusterId, ClusterResponseDto } from './types';

const STALE_MS = 30_000;
const ASK_AGAIN_MS = 20_000;
const GC_MS = 5 * 60_000;

const KNOWN_IDS: ReadonlyArray<ClusterId> = [
  'wave',
  'essence',
  'vibe',
  'neighbors',
  'deep',
  'for_you',
  'top_artists',
  'adjacent',
  'fresh_drops',
  'same_vibe',
  'deep_cuts',
  'same_artist',
  'featured_with',
  'fans_also',
];

export interface UseClusterWaveOptions {
  queryKey: ReadonlyArray<unknown>;
  url: string | null;
  enabled?: boolean;
  staleMs?: number;
  /** Under this name the wave stays on disk and is there at once the next time. */
  keepAs?: string;
}

export function useClusterWave({
  queryKey,
  url,
  enabled = true,
  staleMs,
  keepAs,
}: UseClusterWaveOptions) {
  const fresh = useQuery<ClusterData>({
    queryKey,
    enabled: enabled && !!url,
    staleTime: staleMs ?? STALE_MS,
    gcTime: GC_MS,
    // A busy server gave nothing: the wave comes by itself once it answers.
    refetchInterval: ({ state }) => (state.data?.failed ? ASK_AGAIN_MS : false),
    queryFn: async () => {
      const data = await fetchAndHydrate(url!);
      if (keepAs && data.allTracks.length > 0) void keepWave(keepAs, data);
      return data;
    },
  });
  const kept = useQuery({
    queryKey: ['wave-shelf', keepAs],
    enabled: enabled && !!keepAs,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: () => lastWave(keepAs!),
  });
  const data = fresh.data?.allTracks.length ? fresh.data : (kept.data ?? fresh.data);
  return { data, isLoading: !data && fresh.isLoading, isFetching: fresh.isFetching };
}

export async function fetchAndHydrate(url: string): Promise<ClusterData> {
  let failed = false;
  const dto = await api<ClusterResponseDto>(url).catch(() => {
    failed = true;
    return { clusters: [] } as ClusterResponseDto;
  });

  const uniqueIds = collectUniqueIds(dto);
  if (uniqueIds.length === 0) {
    return { clusters: [], allTracks: [], failed };
  }

  const fakeRecs: RecommendResult[] = uniqueIds.map((id) => ({ id }));
  const hydrated = await hydrateByIds(fakeRecs).catch(() => {
    failed = true;
    return [] as Track[];
  });

  const byId = new Map<string, Track>();
  for (const t of hydrated) {
    const numericId = t.urn.split(':').pop();
    if (numericId) byId.set(numericId, t);
  }

  const clusters: ClusterHydrated[] = [];
  for (const cluster of dto.clusters) {
    if (!isKnownClusterId(cluster.id)) continue;
    const tracks: Track[] = [];
    for (const id of cluster.track_ids) {
      const t = byId.get(String(id));
      if (t) tracks.push(t);
    }
    if (tracks.length === 0) continue;

    if (cluster.neighbors && cluster.neighbors.length > 0) {
      const filteredNeighbors = cluster.neighbors.filter((n) => byId.has(String(n.track_id)));
      if (filteredNeighbors.length > 0) {
        clusters.push({ id: cluster.id, tracks, neighbors: filteredNeighbors });
        continue;
      }
    }
    clusters.push({ id: cluster.id, tracks });
  }

  const allTracks: Track[] = [];
  const seen = new Set<string>();
  // Artist diversity: allow at most MAX_PER_ARTIST tracks per artist in the wave.
  // Tracks that exceed the cap are kept in overflow and appended at the end so
  // nothing is dropped — they just appear later in the queue.
  const MAX_PER_ARTIST = 2;
  const artistCount = new Map<string, number>();
  const overflow: Track[] = [];

  const cursors = clusters.map(() => 0);
  let advanced = true;
  while (advanced) {
    advanced = false;
    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      while (cursors[ci] < c.tracks.length) {
        const t = c.tracks[cursors[ci]++];
        if (seen.has(t.urn)) continue;
        seen.add(t.urn);
        const artistKey = getArtistDisplay(t).primary || t.user?.urn || '';
        const count = artistCount.get(artistKey) ?? 0;
        if (!artistKey || count < MAX_PER_ARTIST) {
          artistCount.set(artistKey, count + 1);
          allTracks.push(t);
          advanced = true;
          break;
        } else {
          // Over the per-artist cap — defer to overflow
          overflow.push(t);
          advanced = true;
          break;
        }
      }
    }
  }

  // Append overflow in original order — same artist won't cluster at the front
  for (const t of overflow) allTracks.push(t);

  return { clusters, allTracks };
}

/** Max tracks to hydrate in one wave load. Caps SoundCloud API usage. */
const MAX_HYDRATE_IDS = 60;

function collectUniqueIds(dto: ClusterResponseDto): string[] {
  const set = new Set<string>();
  for (const c of dto.clusters) {
    for (const id of c.track_ids) {
      set.add(String(id));
      if (set.size >= MAX_HYDRATE_IDS) return Array.from(set);
    }
  }
  return Array.from(set);
}

function isKnownClusterId(id: string): id is ClusterId {
  return (KNOWN_IDS as ReadonlyArray<string>).includes(id);
}
