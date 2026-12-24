/**
 * Puts a text where the voice is, at the wish of the listener: is content with less than the search
 * that runs by itself, listens to other texts too, and goes by the lines the listener has marked.
 */
import { invoke } from '@tauri-apps/api/core';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { Track } from '../stores/player';
import { getCacheInfo } from './cache';
import type { LyricsResult } from './lyrics';
import { askEverywhere } from './lyrics-fetch';
import {
  fitsBetter,
  type Place,
  type Placed,
  placedAfter,
  richness,
  sameTimes,
  type Tap,
} from './lyrics-pick';

/** The file of a track; waits for it while the track is still on its way to the disk. */
async function fileOf(urn: string, signal: AbortSignal): Promise<string> {
  const known = await getCacheInfo(urn);
  if (known) return known.path;
  await new Promise<void>((resolve, reject) => {
    const stop = useCachedUrnsStore.subscribe(({ urns }) => {
      if (!urns.has(urn)) return;
      stop();
      resolve();
    });
    signal.addEventListener('abort', () => {
      stop();
      reject(signal.reason);
    });
  });
  const info = await getCacheInfo(urn);
  if (!info) throw new Error('the file of the track is gone');
  return info.path;
}

const hear = (path: string, text: LyricsResult, taps: Tap[] = []) =>
  invoke<Place | null>('audio_place_lyrics', {
    path,
    times: text.synced?.filter((line) => line.text.trim()).map((line) => line.time) ?? [],
    taps,
  });

/** Where the voice puts a text near the marked lines; null while the track is not on the disk. */
export async function placeByTaps(track: Track, text: LyricsResult, taps: Tap[]) {
  const file = await getCacheInfo(track.urn);
  return file ? hear(file.path, text, taps) : null;
}

/**
 * Places the shown text and then every other one the servers have. `found` hears about the shown
 * text first, whatever came out, and after that about each text that fits better.
 */
export async function tuneLyrics(
  track: Track,
  shown: LyricsResult,
  found: (best: Placed<LyricsResult>) => void,
  signal: AbortSignal,
): Promise<void> {
  // Texts are asked for while the voice is being listened to.
  const answers = shown.source === 'local' ? [] : askEverywhere(track);
  const path = await fileOf(track.urn, signal);
  let best: Placed<LyricsResult> = { text: shown, place: await hear(path, shown) };
  signal.throwIfAborted();
  found(best);
  await Promise.all(
    answers.map(async (answer) => {
      for (const text of await answer) {
        const copy = sameTimes(text.synced ?? [], best.text.synced ?? []);
        if (copy && richness(text) <= richness(best.text)) continue;
        const heard = await hear(path, text);
        signal.throwIfAborted();
        const next = { text, place: heard ?? placedAfter(best, text) };
        // Timed lines the voice agrees with tell where the text with timed words belongs.
        const through = best.place?.sure ? null : placedAfter(next, best.text);
        if (through) best = { text: best.text, place: through };
        else if (fitsBetter(best, next)) best = next;
        else continue;
        found(best);
      }
    }),
  );
}
