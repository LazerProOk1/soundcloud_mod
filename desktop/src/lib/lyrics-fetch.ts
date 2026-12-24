import { create } from 'zustand';
import type { Track } from '../stores/player';
import { resolveTrackMeta, useTrackOverridesStore } from '../stores/track-overrides';
import { lrclibGet, lrclibNames, lrclibSearch, lrclibVersions } from './lrclib';
import { nameSingers } from './lyric-lines';
import { getLyricsByTrack, type LyricsResult, searchLyricsManual } from './lyrics';
import {
  canImprove,
  hasWords,
  isTranscribed,
  laterBy,
  richness,
  SEARCH,
  sameWords,
  timedLines,
} from './lyrics-pick';
import { findWordLyrics } from './lyricsplus';
import { getOfflineLyrics, noteLyrics, rememberLyrics } from './offline-index';
import { queryClient } from './query-client';
import type { SongNames } from './same-song';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';
import { isRepaced, withoutPace } from './track-variants';

/**
 * Normalises a SoundCloud username that may be CamelCase into a spaced name.
 * "KatyPerry" → "Katy Perry", "TheWeeknd" → "The Weeknd".
 * All-lowercase names ("twentyonepilots") are returned unchanged.
 */
function normalizeArtistName(name: string): string {
  const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return spaced !== name ? spaced : name;
}

/**
 * Strips trailing upload-time annotations that are NOT part of the real song title
 * and would break exact-match lookups on LRCLib/backends.
 *
 * Examples:
 *   "звезда по имени солнце (2000 лет война)"  → "звезда по имени солнце"
 *   "Blinding Lights [Radio Edit]"              → "Blinding Lights"
 *   "Come As You Are (Remastered 2021)"         → "Come As You Are"
 *   "Lose Yourself (From 8 Mile Soundtrack)"    → "Lose Yourself"
 *
 * Leading parens like "(Keep Feeling) Fascination" are left untouched.
 * Multiple trailing groups are stripped iteratively.
 */
function cleanSearchTitle(title: string): string {
  let t = title.trim();
  // Iteratively remove trailing (…) / […] / （…） / 【…】 groups
  for (let i = 0; i < 3; i++) {
    const stripped = t.replace(/\s*[([（【][^)\]）】]{0,60}[)\]）】]\s*$/, '').trim();
    if (stripped === t || stripped.length === 0) break;
    t = stripped;
  }
  return withoutPace(t);
}

/** Returns the first promise that resolves with synced lyrics that fit, or null if none do. */
export function firstSynced(
  promises: Promise<LyricsResult | null>[],
  fits: (text: LyricsResult) => boolean = () => true,
): Promise<LyricsResult | null> {
  return new Promise((resolve) => {
    let remaining = promises.length;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    for (const p of promises) {
      p.then((r) => {
        if (r?.synced?.length && fits(r)) resolve(r);
        else if (--remaining === 0) resolve(null);
      }).catch(() => {
        if (--remaining === 0) resolve(null);
      });
    }
  });
}

/** What a track is looked up by: the names the listener corrected go before its own. */
export function searchNames(track: Track) {
  const song = getSong(track);
  const artist = getArtistDisplay(track).primary;
  const resolved = resolveTrackMeta(track.urn, song.title, artist);
  return {
    searchArtist: normalizeArtistName(resolved.artist),
    searchTitle: resolved.title,
    cleanTitle: cleanSearchTitle(resolved.title),
    /** Who sings is known: a song of the same name by somebody else is another song. */
    sure: resolved.artist !== artist || isArtistKnown(track),
  };
}

/** Names of several performers: "A & B", "A feat. B", "A x B". */
const SEVERAL = /[&,]|\b(feat|ft)\b|\s[xх]\s/iu;
const SECTIONS_WAIT_MS = 2_500;

/**
 * Timed texts do not say who sings a line; untimed ones often do, in their section titles. Only a
 * song of several performers waits for such a text.
 */
async function withSingers(
  found: LyricsResult,
  names: string,
  other: Promise<LyricsResult | null>,
): Promise<LyricsResult> {
  const { synced } = found;
  if (!synced) return found;
  const own = nameSingers(synced, found.plain);
  if (own !== synced || !SEVERAL.test(names)) return { ...found, synced: own };
  const late = new Promise<null>((resolve) => setTimeout(resolve, SECTIONS_WAIT_MS, null));
  const sections = await Promise.race([other.catch(() => null), late]);
  return { ...found, synced: nameSingers(synced, sections?.plain ?? null) };
}

/** How long a text with the time of its lines waits for one with the time of its words. */
const WORDS_WAIT_MS = 1_800;

/** Pause before the word server is asked again after it gave no answer. */
const ASK_AGAIN_MS = 4_000;

/**
 * The text with word times, asked for by the names of the track and then by the names lrclib has.
 * Undefined when the server gave no answer at all: that says nothing about the song.
 */
async function findWords(asked: SongNames & { artist: string }) {
  const ask = (song: typeof asked) =>
    findWordLyrics(song).catch(async () => {
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
      return findWordLyrics(song).catch(() => undefined);
    });
  const own = await ask(asked);
  if (own?.synced || !asked.seconds) return own;
  let best = own;
  for (const { title, artist = asked.artist } of await lrclibNames(asked)) {
    const found = await ask({ ...asked, title, artist });
    if (found?.synced) return found;
    best ??= found;
  }
  return best;
}

interface Found {
  /** The best text at hand. */
  text: LyricsResult | null;
  /** The text with word times, which may still be on its way. */
  words: Promise<LyricsResult | null | undefined>;
}

/** The richest text the network has. `words` false leaves the word server alone. */
async function findLyrics(track: Track, words: boolean): Promise<Found> {
  const { searchArtist, searchTitle, cleanTitle, sure } = searchNames(track);
  const durationSec = track.duration > 0 ? track.duration / 1000 : undefined;
  const titleCleaned = cleanTitle !== searchTitle; // did stripping change anything?
  // A sped up song is shorter than the one its text was made for: the length would only mislead.
  const repaced = isRepaced(track);
  const asked = { artist: searchArtist, title: cleanTitle, seconds: durationSec, sure, repaced };
  const readable = (text: LyricsResult) => !isTranscribed(text, searchTitle);

  // Round 1: words, backend by URN, lrclib exact-match (full title + cleaned title), all at once.
  const wordsP = words
    ? findWords(repaced ? { ...asked, seconds: undefined } : asked)
    : Promise.resolve(null);
  const urnP = getLyricsByTrack(track.urn);
  const lrcP = lrclibGet(searchArtist, searchTitle, durationSec);
  const lrcCleanP = titleCleaned
    ? lrclibGet(searchArtist, cleanTitle, durationSec)
    : Promise.resolve(null);
  const done = async (text: LyricsResult): Promise<Found> => ({
    text: await withSingers(text, `${searchArtist} ${searchTitle}`, urnP),
    words: wordsP,
  });
  // Words that come first are taken, but nothing waits for them: their server can take half a
  // minute, and all that time a song that has timed lines was shown without any.
  const wordsFirst = new Promise<LyricsResult>((resolve) => {
    void wordsP.then((text) => text?.synced && readable(text) && resolve(text));
  });
  const first = (asked: Promise<LyricsResult | null>[]) =>
    Promise.race([firstSynced(asked, readable), wordsFirst]);
  const synced1 = await first([urnP, lrcP, lrcCleanP]);
  if (synced1) {
    const late = new Promise<null>((resolve) => setTimeout(resolve, WORDS_WAIT_MS, null));
    const best = hasWords(synced1) ? synced1 : await Promise.race([wordsP, late]);
    return done(best && hasWords(best) && readable(best) ? best : synced1);
  }

  // Round 2: backend fuzzy + lrclib fuzzy — full title + cleaned title + title-only
  const backendP = repaced
    ? searchLyricsManual(searchArtist, cleanTitle)
    : searchLyricsManual(searchArtist, searchTitle, track.duration);
  const fuzzyP = lrclibSearch({ ...asked, title: searchTitle });
  const fuzzyCleanP = titleCleaned ? lrclibSearch(asked) : Promise.resolve(null);
  // Title-only catches tracks where the artist's name is still wrong or unknown. It says less, so it
  // never goes before an answer that knows the artist.
  const titleOnlyP = lrclibSearch(asked, true);
  const synced2 = (await first([backendP, fuzzyP, fuzzyCleanP])) ?? (await first([titleOnlyP]));
  if (synced2) return done(synced2);

  // Nothing is timed: the best plain text, and one in the wrong letters after all others.
  const all = await Promise.all(
    [fuzzyP, fuzzyCleanP, titleOnlyP, backendP, lrcP, lrcCleanP, urnP].map((p) =>
      p.catch(() => null),
    ),
  );
  const text =
    all.find((found) => found?.plain && readable(found)) ??
    all.find((found) => found?.synced?.length) ??
    all.find((found) => found?.plain) ??
    null;
  return { text, words: wordsP };
}

/**
 * Every timed text the servers have for a track, each answer as it comes. For a listener who asked
 * for a better one: a track that is only played takes the first text that will do.
 */
export function askEverywhere(track: Track): Promise<LyricsResult[]>[] {
  const { searchArtist, searchTitle, cleanTitle, sure } = searchNames(track);
  // The text of a sped up song was made for a longer one.
  const length = isRepaced(track) ? 0 : track.duration;
  const seconds = length > 0 ? length / 1000 : undefined;
  const asked = { artist: searchArtist, title: cleanTitle, seconds, sure };
  const timed = (texts: (LyricsResult | null | undefined)[]) =>
    texts.filter(
      (text): text is LyricsResult => !!text?.synced?.length && !isTranscribed(text, searchTitle),
    );
  return [
    findWords(asked).then((text) => [text]),
    lrclibVersions(asked),
    getLyricsByTrack(track.urn).then((text) => [text]),
    searchLyricsManual(searchArtist, cleanTitle, length).then((text) => [text]),
  ].map((answer) => answer.then(timed).catch(() => []));
}

/**
 * Shows a better text in place of the stored one. A shift the listener has set was made for the old
 * text, so it is carried over; when that cannot be done, the old one stays.
 */
function offer(track: Track, stored: LyricsResult, found: LyricsResult) {
  const asked = { askedAt: Date.now(), search: SEARCH };
  // What an earlier search took for the song and has nothing in common with it.
  const wrong = stored.search !== SEARCH && !sameWords(stored, found);
  const { overrides, setOverride } = useTrackOverridesStore.getState();
  if (wrong) setOverride(track.urn, { lyricsOffset: undefined, lyricsPace: undefined });
  const { lyricsOffset: mine, lyricsPace = 1 } = (!wrong && overrides[track.urn]) || {};
  const moved =
    mine === undefined || !stored.synced || !found.synced
      ? 0
      : laterBy(stored.synced, found.synced);
  if ((!wrong && richness(found) <= richness(stored)) || moved === null) {
    void noteLyrics(track.urn, asked);
    return;
  }
  if (mine !== undefined) setOverride(track.urn, { lyricsOffset: mine + moved * lyricsPace });
  const better = { ...found, ...asked };
  void rememberLyrics(track.urn, better);
  queryClient.setQueryData(lyricsQueryKey(track), better);
}

/** The stored text. One without real times counts as untimed, whatever was made of it. */
async function storedText(track: Track): Promise<LyricsResult | null> {
  const text = await getOfflineLyrics(track.urn);
  if (!text?.synced?.length || timedLines(text.synced)) return text;
  // The listener tried to align what could not be aligned.
  const { setOverride } = useTrackOverridesStore.getState();
  setOverride(track.urn, { lyricsOffset: undefined, lyricsPace: undefined });
  const plain = text.synced.map((line) => line.text).join('\n');
  return { ...text, synced: null, plain, chosen: false, search: undefined };
}

/** Tracks whose better text is still on its way. */
export const useLyricsSearch = create<{ urns: ReadonlySet<string> }>(() => ({ urns: new Set() }));
const searching = (urn: string, on: boolean) =>
  useLyricsSearch.setState(({ urns }) => {
    const next = new Set(urns);
    if (on) next.add(urn);
    else next.delete(urn);
    return { urns: next };
  });

/** Puts the text with word times in place of the shown one as soon as its server answers. */
async function awaitWords(track: Track, words: Found['words']) {
  const late = await words;
  // No answer is not a "no": the next play asks again.
  if (late === undefined) return noteLyrics(track.urn, { askedAt: 0 });
  const now = late && (await storedText(track));
  if (now && !now.chosen && !isTranscribed(late, searchNames(track).searchTitle))
    offer(track, now, late);
}

/** Looks for a better text than the stored one. */
async function improve(track: Track, stored: LyricsResult) {
  const { text, words } = await findLyrics(track, true);
  if (text) offer(track, stored, text);
  await awaitWords(track, words);
}

const inBackground = (track: Track, search: Promise<unknown>) => {
  searching(track.urn, true);
  void search.catch(() => {}).finally(() => searching(track.urn, false));
};

/**
 * Lyrics for a track: the stored text at once, with a search for a better one behind it, or what
 * the network has. A text without times used to be kept for good, even when the servers that have
 * the times were only down that minute.
 */
export async function fetchLyricsForTrack(
  track: Track,
  words = true,
): Promise<LyricsResult | null> {
  const stored = await storedText(track);
  if (stored) {
    if (words && canImprove(stored)) inBackground(track, improve(track, stored));
    return stored.synced ? { ...stored, synced: nameSingers(stored.synced, stored.plain) } : stored;
  }
  const found = await findLyrics(track, words);
  const best = found.text ?? (await found.words);
  if (!best) return null;
  const text: LyricsResult = { ...best, search: SEARCH };
  void rememberLyrics(track.urn, words ? { ...text, askedAt: Date.now() } : text);
  if (words && !hasWords(text)) inBackground(track, awaitWords(track, found.words));
  return text;
}

/** Query key for the auto lyrics query (matches the key used in LyricsPane). */
export function lyricsQueryKey(track: Track) {
  return ['lyrics', 'track', track.urn, track.title] as const;
}

/**
 * Batch-fetch and locally cache lyrics for a list of tracks.
 * Runs up to `concurrency` fetches in parallel, skips tracks that are
 * already in the offline lyrics cache.
 *
 * Fire-and-forget: does not throw. Suitable for background use alongside
 * audio caching (cache_likes, preloads, etc.).
 */
export async function cacheLyricsForTracks(
  tracks: Track[],
  concurrency = 3,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  let done = 0;
  const total = tracks.length;

  // Process in sliding-window batches to respect concurrency limit
  let idx = 0;

  async function runOne(track: Track): Promise<void> {
    try {
      // Skip if already cached
      const cached = await getOfflineLyrics(track.urn);
      if (cached?.synced?.length || cached?.plain) return;
      // A whole library is not asked of the word server; a track gets its words when it is played.
      await fetchLyricsForTrack(track, false);
    } catch {
      // Lyrics are best-effort — never block the bulk operation
    } finally {
      done++;
      onProgress?.(done, total);
    }
  }

  // Spawn `concurrency` workers that each pull from the shared index
  async function worker(): Promise<void> {
    while (idx < tracks.length) {
      const track = tracks[idx++];
      await runOne(track);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, tracks.length) }, worker);
  await Promise.all(workers);
}
