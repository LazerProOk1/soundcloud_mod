import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLyricsStore } from '../stores/lyrics';
import { type Track, usePlayerStore } from '../stores/player';
import { fetchLyricsForTrack, lyricsQueryKey } from './lyrics-fetch';

/** Not at once: a track that is only flicked through is not worth a request. */
const SETTLED_MS = 1_500;
/** The word server can take half a minute, so the next track is asked for while this one plays. */
const NEXT_MS = 12_000;
/** Whoever reads along sees at once when the text of the next song is missing. */
const READING_MS = 4_000;

const prefetch = (qc: QueryClient, track: Track) =>
  void qc.prefetchQuery({
    queryKey: lyricsQueryKey(track),
    queryFn: () => fetchLyricsForTrack(track),
    staleTime: Number.POSITIVE_INFINITY,
  });

/** The track so many places after the one that plays; the second only for a listener who reads along. */
export function useUpcoming(step: 1 | 2): Track | undefined {
  const isReading = useLyricsStore((s) => s.open);
  return usePlayerStore((s) =>
    s.isPlaying && (step === 1 || isReading) ? s.queue[s.queueIndex + step] : undefined,
  );
}

function usePrefetch(track: Track | undefined, wait: number) {
  const qc = useQueryClient();
  const current = usePlayerStore((s) => s.currentTrack?.urn);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (!track) return;
    const timer = setTimeout(prefetch, wait, qc, track);
    return () => clearTimeout(timer);
  }, [track?.urn, current, wait, qc]);
}

/**
 * Has the lyrics of the current track and of those after it ready before they are looked at.
 * Mounted once in AppShell.
 */
export function useLyricsPrefetch() {
  const next = useLyricsStore((s) => s.open) ? READING_MS : NEXT_MS;
  usePrefetch(usePlayerStore((s) => s.currentTrack) ?? undefined, SETTLED_MS);
  usePrefetch(useUpcoming(1), next);
  usePrefetch(useUpcoming(2), next);
}
