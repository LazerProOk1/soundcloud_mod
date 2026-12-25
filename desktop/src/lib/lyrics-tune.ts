/**
 * Puts a text where the voice is, at the wish of the listener: is content with less than the search
 * that runs by itself, listens to other texts too, and goes by the lines the listener has marked.
 */
import { invoke } from '@tauri-apps/api/core';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { Track } from '../stores/player';
import { getCacheInfo } from './cache';
import type { LyricsResult } from './lyrics';
import type { Version } from './lyrics-agree';
import { askByTitle, askEverywhere, versionsFor } from './lyrics-fetch';
import { toPlace } from './lyrics-fit';
import {
  bestFirst,
  fitsBetter,
  looksLike,
  type Offered,
  type Place,
  type Placed,
  placedAfter,
  richness,
  sameTimes,
  type Tap,
  trusted,
} from './lyrics-pick';

/** Nobody waits longer than this for a server while there is something to show. */
const SOON_MS = 4_000;
/** Songs with a common name have a hundred namesakes. */
export const MOST_NAMESAKES = 12;

export const soon = <T>(answer: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([answer, new Promise<T>((resolve) => setTimeout(resolve, SOON_MS, otherwise))]);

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

/** The places a text may stand at, the best first. */
const hear = (
  path: string,
  track: Track,
  text: LyricsResult,
  { taps = [], versions = [] }: { taps?: Tap[]; versions?: Version[] },
) => invoke<Place[]>('audio_place_lyrics', { path, ...toPlace(track, text, versions), taps });

/** Where the voice puts a text near the marked lines; null while the track is not on the disk. */
export async function placeByTaps(track: Track, text: LyricsResult, taps: Tap[]) {
  const file = await getCacheInfo(track.urn);
  return file ? ((await hear(file.path, track, text, { taps }))[0] ?? null) : null;
}

/** The best place of a text; null while the track is not on the disk or the voice says nothing. */
export async function placeOf(track: Track, text: LyricsResult, own: boolean) {
  const file = text.synced && (await getCacheInfo(track.urn));
  if (!file) return null;
  // The other releases of this song say nothing about one that only has the same name.
  const versions = own
    ? await soon(
        versionsFor(track).catch(() => []),
        [],
      )
    : [];
  return (await hear(file.path, track, text, { versions }))[0] ?? null;
}

/** A text and all places it may stand at, the best first. */
export interface Heard extends Placed<LyricsResult> {
  places: Place[];
}

/**
 * Places the shown text and then every other one the servers have. `found` hears about the best
 * text at hand, at first even if its place is only a guess, and then about each one that fits better.
 */
export async function tuneLyrics(
  track: Track,
  shown: LyricsResult,
  found: (best: Heard) => void,
  signal: AbortSignal,
): Promise<void> {
  // Texts are asked for while the track is still on its way to the disk.
  const answers = shown.source === 'local' ? [] : askEverywhere(track);
  const known = soon(
    versionsFor(track).catch(() => []),
    [],
  );
  const path = await fileOf(track.urn, signal);
  const versions = await known;
  const placed = async (text: LyricsResult): Promise<Heard> => {
    const places = text.synced ? await hear(path, track, text, { versions }) : [];
    signal.throwIfAborted();
    return { text, place: places[0] ?? null, places };
  };
  let best = await placed(shown);
  let told = false;
  const tell = () => {
    told = true;
    found(best);
  };
  if (trusted(best)) tell();
  const others = Promise.all(
    answers.map(async (answer) => {
      for (const text of await answer) {
        if (!text.synced) continue;
        const copy = sameTimes(text.synced, best.text.synced ?? []);
        if (copy && richness(text) <= richness(best.text)) continue;
        let next = await placed(text);
        const near = trusted(next) < trusted(best) ? placedAfter(best, text) : null;
        if (near) next = { text, place: near, places: [near, ...next.places] };
        // Timed lines the voice agrees with tell where the text with timed words belongs.
        const through = trusted(next) > trusted(best) ? placedAfter(next, best.text) : null;
        if (through) best = { text: best.text, place: through, places: [through, ...best.places] };
        else if (fitsBetter(best, next)) best = next;
        else continue;
        tell();
      }
    }),
  );
  if (!told) {
    // Another text may fit for sure: a guess waits for the quick servers.
    await soon(others, []);
    signal.throwIfAborted();
    if (!told) tell();
  }
  await others;
}

/** What the listener has seen of a track since the app was started: it is not offered again. */
const seen = new Map<string, Placed<LyricsResult>[]>();

/**
 * The best text that does not look like the ones already shown. `all` were shown already, and the
 * next search starts from the first one again, or there are `none` but this one.
 */
export async function otherLyrics(
  track: Track,
  shown: Placed<LyricsResult>,
  signal: AbortSignal,
): Promise<Placed<LyricsResult> | 'all' | 'none'> {
  const before = [...(seen.get(track.urn) ?? []), shown];
  seen.set(track.urn, before);
  const [byTitle, ...answers] = await Promise.all([
    soon(
      askByTitle(track).catch(() => ({ own: [], others: [] })),
      { own: [], others: [] },
    ),
    ...askEverywhere(track).map((answer) => soon(answer, [])),
  ]);
  signal.throwIfAborted();
  const texts = [
    ...[...answers.flat(), ...byTitle.own].map((text) => ({ text, own: true })),
    ...byTitle.others.slice(0, MOST_NAMESAKES).map((text) => ({ text, own: false })),
  ];
  const offers = await Promise.all(
    texts.map(
      async ({ text, own }): Promise<Offered<LyricsResult>> => ({
        text,
        own,
        place: await placeOf(track, text, own),
      }),
    ),
  );
  signal.throwIfAborted();
  const next = offers
    .filter((offer) => !before.some((one) => looksLike(one, offer)))
    .sort(bestFirst)[0];
  if (next) {
    before.push(next);
    return next;
  }
  seen.delete(track.urn);
  return before.length > 1 ? 'all' : 'none';
}
