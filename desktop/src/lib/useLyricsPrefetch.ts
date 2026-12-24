import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { type Track, usePlayerStore } from '../stores/player';
import { fetchLyricsForTrack, lyricsQueryKey } from './lyrics-fetch';

/** Not at once: a track that is only flicked through is not worth a request. */
const SETTLED_MS = 1_500;
/** The word server can take half a minute, so the next track is asked for while this one plays. */
const NEXT_MS = 12_000;

const prefetch = (qc: QueryClient, track: Track) =>
  void qc.prefetchQuery({
    queryKey: lyricsQueryKey(track),
    queryFn: () => fetchLyricsForTrack(track),
    staleTime: Number.POSITIVE_INFINITY,
  });

/**
 * Has the lyrics of the current and of the next track ready before the panel is opened.
 * Mounted once in AppShell.
 */
export function useLyricsPrefetch() {
  const qc = useQueryClient();
  const current = usePlayerStore((s) => s.currentTrack);
  const next = usePlayerStore((s) => (s.isPlaying ? s.queue[s.queueIndex + 1] : undefined));

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(prefetch, SETTLED_MS, qc, current);
    return () => clearTimeout(timer);
  }, [current?.urn, qc]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(prefetch, NEXT_MS, qc, next);
    return () => clearTimeout(timer);
  }, [next?.urn, current?.urn, qc]);
}
