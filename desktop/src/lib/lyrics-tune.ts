/**
 * Puts a text where the voice is, at the wish of the listener: looks farther than the search that
 * runs by itself, at any pace, and asks for better texts at the same time.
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

/** How loud the voice of a track is, ten times a second. */
export const hearVoice = async (track: Track, signal: AbortSignal) =>
  invoke<number[]>('audio_hear_voice', { path: await fileOf(track.urn, signal) });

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
  const hear = (text: LyricsResult) =>
    invoke<Place | null>('audio_place_lyrics', {
      path,
      times: text.synced?.filter((line) => line.text.trim()).map((line) => line.time) ?? [],
    });
  let best: Placed<LyricsResult> = { text: shown, place: await hear(shown) };
  signal.throwIfAborted();
  found(best);
  await Promise.all(
    answers.map(async (answer) => {
      for (const text of await answer) {
        const copy = sameTimes(text.synced ?? [], best.text.synced ?? []);
        if (copy && richness(text) <= richness(best.text)) continue;
        const heard = await hear(text);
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
