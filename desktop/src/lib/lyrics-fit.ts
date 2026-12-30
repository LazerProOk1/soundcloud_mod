/** Puts the lines of a text where they are sung in the recording that plays. */
import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { useMemo } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { Track } from '../stores/player';
import { type TrackOverride, useTrackOverridesStore } from '../stores/track-overrides';
import { getCacheInfo } from './cache';
import { lrclibRelease } from './lrclib';
import { retimeLyrics } from './lyric-lines';
import type { LyricLine, LyricsFit, LyricsResult } from './lyrics';
import {
  findSlips,
  isLost,
  isOtherVersion,
  putRight,
  toldPlaces,
  type Version,
} from './lyrics-agree';
import { searchNames, versionsFor } from './lyrics-fetch';
import { hasWords, sameTimes } from './lyrics-pick';
import { noteLyrics } from './offline-index';
import { isRepaced } from './track-variants';

/** Texts are timed by hand: a smaller difference is not a reason to move a line. */
const NOTICED_SECS = 0.4;

/**
 * What an earlier way of listening could not place is heard once more: the second one notices an
 * upload that runs faster or slower without saying so, the third one asks for the length of the
 * release where a text does not tell it, the fourth one looks far and at any pace, the fifth one
 * knows where the text stands in every other release, the sixth one hears single words and believes
 * the text itself before other releases, the seventh one says when nobody can tell the place, the
 * eighth one puts right the lines that everybody else times otherwise.
 */
export const HEARING = 8;

/** Everything the native side needs to look for the place of a text. */
export const toPlace = (track: Track, text: LyricsResult, versions: Version[]) => {
  const lines = text.synced?.filter((line) => line.text.trim()) ?? [];
  return {
    times: {
      lines: lines.map((line) => line.time),
      words: lines.flatMap(({ time, words }) => words?.map((word) => time + word.start) ?? []),
    },
    told: toldPlaces(text.synced ?? [], versions, track.duration / 1000, text.duration),
  };
};

/** Hears from the sound where the text belongs; null when it already fits or the sound is not clear. */
async function fitLyrics(track: Track, lyrics: LyricsResult): Promise<LyricsFit | null> {
  // Listened to once: the same text keeps its place for good.
  if (lyrics.fit !== undefined && lyrics.hearing === HEARING) return lyrics.fit;
  const info = await getCacheInfo(track.urn);
  if (!info || !lyrics.synced) return null;
  const versions = await versionsFor(track).catch(() => null);
  const { synced } = lyrics;
  // A text that does not say what it was timed to: most of its copies elsewhere do.
  const copy = versions?.find((version) => sameTimes(version.synced, synced));
  let duration = lyrics.duration ?? copy?.duration;
  const repaced = isRepaced(track);
  if (duration === undefined && repaced) {
    const { searchArtist, cleanTitle } = searchNames(track);
    // It belongs to the release, most likely.
    duration = await lrclibRelease(searchArtist, cleanTitle);
  }
  // Times of words are measured, not typed, and a file of the listener's own is as they want it.
  const isTyped = !repaced && !hasWords(lyrics) && lyrics.source !== 'local';
  const slips = isTyped ? findSlips(synced, versions ?? [], track.duration / 1000) : [];
  const right = { ...lyrics, synced: putRight(synced, slips), duration };
  const asked = toPlace(track, right, versions ?? []);
  const heard = await invoke<LyricsFit | null>('audio_fit_lyrics', {
    path: info.path,
    ...asked,
    madeFor: duration ?? null,
    repaced,
  });
  const lost =
    isOtherVersion(track.duration / 1000, duration) && isLost(heard, { told: asked.told, repaced });
  const noticed = heard && (heard.pace !== 1 || Math.abs(heard.shift) >= NOTICED_SECS);
  const itself = { shift: 0, pace: 1 };
  const place = lost ? { ...itself, ...heard, lost } : noticed ? heard : null;
  const fit = slips.length ? { ...(place ?? itself), slips } : place;
  // Without the other releases the text is heard once more next time.
  void noteLyrics(track.urn, { duration, fit, hearing: versions ? HEARING : undefined });
  return fit;
}

/**
 * Where the listener has put the lines. A mark without a pace was made when only the start could be
 * moved, so it was right for a part of the song at best: what the voice says goes before it.
 */
function markedPlace(mine: TrackOverride, fit: LyricsFit | null | undefined): LyricsFit {
  const { lyricsOffset: shift = 0, lyricsPace: pace } = mine;
  if (pace !== undefined) return { shift, pace };
  return fit?.score ? fit : { shift, pace: 1 };
}

/**
 * The timed lines of a track as this recording sings them. A place the listener has set goes before
 * the one that was heard.
 */
export function useFittedLyrics(track: Track, lyrics: LyricsResult | null | undefined) {
  const lines = lyrics?.synced?.length ? lyrics.synced : null;
  // The whole file is needed; it is there soon after a track starts.
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const mine = useTrackOverridesStore((s) => s.overrides[track.urn]);
  const { data: fit, isError } = useQuery({
    queryKey: ['lyrics', 'fit', track.urn, lines?.map((line) => line.time)],
    queryFn: () => (lyrics ? fitLyrics(track, lyrics) : null),
    enabled: onDisk && !!lines,
    initialData: lyrics?.hearing === HEARING ? lyrics.fit : undefined,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const marked = mine?.lyricsOffset !== undefined;
  const { shift, pace } = (marked ? markedPlace(mine, fit) : fit) ?? { shift: 0, pace: 1 };
  const slips = fit?.slips;
  /** The listener has not said that these lines are in their place. */
  const open = !!lines && !marked && !lyrics?.chosen;
  const fitted: LyricLine[] | null = useMemo(
    () =>
      lines && (shift || pace !== 1 || slips)
        ? retimeLyrics(putRight(lines, slips), shift, pace)
        : lines,
    [lines, shift, pace, slips],
  );
  return {
    lines: fitted,
    shift,
    pace,
    /** A text of another version stands still until it is known where its lines are sung. */
    still:
      open &&
      fit === undefined &&
      !isError &&
      isOtherVersion(track.duration / 1000, lyrics?.duration),
    /** Lines that light up while other words are sung are worse than a text that stands still. */
    lost: open && !!fit?.lost,
  };
}
