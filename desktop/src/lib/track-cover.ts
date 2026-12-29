/** The cover of a track wherever it is drawn. One uploaded without a cover gets it from outside. */
import { useEffect } from 'react';
import { useFoundCoversStore } from '../stores/found-covers';
import type { Track } from '../stores/player';
import { findMissingArtwork } from './artwork-fallback';
import { art } from './formatters';

/** The catalogue did not answer: it may have had enough questions for this minute. */
const REFUSED_MS = 60_000;

/** Tracks on the page whose cover is looked for, one after another. */
const waiting = new Map<string, Track>();
/** What the catalogue does not have is asked for once more after a restart: it grows. */
const asked = new Set<string>();
let working = false;

async function work() {
  if (working) return;
  working = true;
  for (const [urn, track] of waiting) {
    const answered = (await findMissingArtwork(track, true)) !== undefined;
    if (answered) asked.add(urn);
    // Gone from the page while it was looked for.
    if (!waiting.delete(urn) || answered) continue;
    // Still on the page: it goes last and gets another try.
    waiting.set(urn, track);
    await new Promise((resolve) => setTimeout(resolve, REFUSED_MS));
  }
  working = false;
}

/** Null while there is nothing to show; `size` as for `art`. */
export function useTrackCover(track: Track | null | undefined, size?: string): string | null {
  const urn = track?.urn ?? '';
  const own = art(track?.artwork_url, size);
  const found = useFoundCoversStore((s) => (own ? null : s.covers[urn]));
  const missing = !!track && !own && !found;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (!missing || !track || asked.has(urn)) return;
    waiting.set(urn, track);
    void work();
    return () => {
      waiting.delete(urn);
    };
  }, [missing, urn]);

  if (own || found) return own ?? art(found, size);
  // As on SoundCloud itself, whoever uploaded the track stands in for its cover.
  return found === null ? art(track?.user?.avatar_url, size) : null;
}
