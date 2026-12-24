/** Puts the lines of a text where they are sung in the recording that plays. */
import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { useMemo } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { Track } from '../stores/player';
import { useTrackOverridesStore } from '../stores/track-overrides';
import { getCacheInfo } from './cache';
import { lrclibLength, lrclibRelease } from './lrclib';
import { retimeLyrics } from './lyric-lines';
import type { LyricLine, LyricsFit, LyricsResult } from './lyrics';
import { searchNames } from './lyrics-fetch';
import { noteLyrics } from './offline-index';
import { isRepaced } from './track-variants';

/** Texts are timed by hand: a smaller difference is not a reason to move a line. */
const NOTICED_SECS = 0.4;

/**
 * What an earlier way of listening could not place is heard once more: the second one notices an
 * upload that runs faster or slower without saying so, the third one asks for the length of the
 * release where a text does not tell it, the fourth one looks far and at any pace.
 */
const HEARING = 4;

/** Hears from the sound where the text belongs; null when it already fits or the sound is not clear. */
async function fitLyrics(track: Track, lyrics: LyricsResult): Promise<LyricsFit | null> {
  // Listened to once: the same text keeps its place for good.
  if (lyrics.fit !== undefined && lyrics.hearing === HEARING) return lyrics.fit;
  const info = await getCacheInfo(track.urn);
  if (!info || !lyrics.synced) return null;
  let { duration } = lyrics;
  const repaced = isRepaced(track);
  if (duration === undefined && (repaced || lyrics.source === 'lrclib')) {
    const { searchArtist, cleanTitle } = searchNames(track);
    duration = await lrclibLength(searchArtist, cleanTitle, lyrics.synced);
    // A text that does not say what it was timed to belongs to the release, most likely.
    if (repaced) duration ??= await lrclibRelease(searchArtist, cleanTitle);
  }
  const fit = await invoke<LyricsFit | null>('audio_fit_lyrics', {
    path: info.path,
    times: lyrics.synced.filter((line) => line.text.trim()).map((line) => line.time),
    madeFor: duration ?? null,
    repaced,
  });
  const noticed = fit && (fit.pace !== 1 || Math.abs(fit.shift) >= NOTICED_SECS) ? fit : null;
  void noteLyrics(track.urn, { duration, fit: noticed, hearing: HEARING });
  return noticed;
}

/**
 * The timed lines of a track as this recording sings them. A place the listener has set goes before
 * the one that was heard.
 */
export function useFittedLyrics(track: Track, lyrics: LyricsResult | null | undefined) {
  const lines = lyrics?.synced?.length ? lyrics.synced : null;
  // The whole file is needed; it is there soon after a track starts.
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const mine = useTrackOverridesStore((s) => s.overrides[track.urn]?.lyricsOffset);
  const myPace = useTrackOverridesStore((s) => s.overrides[track.urn]?.lyricsPace);
  const { data: fit } = useQuery({
    queryKey: ['lyrics', 'fit', track.urn, lines?.map((line) => line.time)],
    queryFn: () => (lyrics ? fitLyrics(track, lyrics) : null),
    enabled: onDisk && !!lines,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const shift = mine ?? fit?.shift ?? 0;
  const pace = myPace ?? fit?.pace ?? 1;
  const fitted: LyricLine[] | null = useMemo(
    () => (lines && (shift || pace !== 1) ? retimeLyrics(lines, shift, pace) : lines),
    [lines, shift, pace],
  );
  return { lines: fitted, shift, pace };
}
