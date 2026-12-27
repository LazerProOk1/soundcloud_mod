import { create } from 'zustand';
import type { Track } from '../stores/player';
import { resolveTrackMeta, useTrackOverridesStore } from '../stores/track-overrides';
import {
  type LyricsVersion,
  lrclibByTitle,
  lrclibGet,
  lrclibNames,
  lrclibSearch,
  lrclibVersions,
} from './lrclib';
import { nameSingers } from './lyric-lines';
import { getLyricsByTrack, type LyricsResult, searchLyricsManual, WORDLESS } from './lyrics';
import { placeThrough, relate } from './lyrics-agree';
import {
  canImprove,
  hasWords,
  isTranscribed,
  richness,
  SEARCH,
  sameWords,
  timedLines,
  withoutPreface,
} from './lyrics-pick';
import { findWordLyrics } from './lyricsplus';
import { getOfflineLyrics, noteLyrics, rememberLyrics } from './offline-index';
import { queryClient } from './query-client';
import type { SongNames } from './same-song';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';
import { isCalledWordless, isRepaced, withoutPace } from './track-variants';
import { withSingleQuotes } from './word-lines';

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

/**
 * Returns the first promise that resolves with synced lyrics that fit or knows that the song has no
 * words, or null if none do.
 */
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
        if (r?.wordless || (r?.synced?.length && fits(r))) resolve(r);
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
  /** Who sings is known: a song of the same name by somebody else is another song. */
  const sure = resolved.artist !== artist || isArtistKnown(track);
  // Some uploads write "й" as two signs, and the servers find nothing by such a name.
  const title = resolved.title.normalize('NFC');
  const name = resolved.artist.normalize('NFC').replace(/\s*\(.*\)\s*$/, '') || resolved.artist;
  return {
    // Only the name of an account is written together; "OutKast" is spelled that way.
    searchArtist: sure ? name : normalizeArtistName(name),
    searchTitle: title,
    cleanTitle: cleanSearchTitle(title),
    sure,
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

type Asked = SongNames & { artist: string };

/** How long a text with the time of its lines waits for one with the time of its words. */
const WORDS_WAIT_MS = 1_800;

/** Pause before the word server is asked again after it gave no answer. */
const ASK_AGAIN_MS = 4_000;

/**
 * The text with word times, asked for by the names of the track and then by the names lrclib has.
 * Undefined when the server gave no answer at all: that says nothing about the song.
 */
async function findWords(asked: Asked) {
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
  const late = () => new Promise<null>((resolve) => setTimeout(resolve, WORDS_WAIT_MS, null));
  /** For a song without words the other servers have those of its vocal remix, or of any song. */
  const first = async (others: Promise<LyricsResult | null>[], lrclib: typeof others) => {
    const found = await Promise.race([firstSynced([...others, ...lrclib], readable), wordsFirst]);
    const known = found && (await Promise.race([firstSynced(lrclib), late()]));
    return known?.wordless ? known : found;
  };
  const wordless: Found = { text: WORDLESS, words: Promise.resolve(null) };
  const synced1 = await first([urnP], [lrcP, lrcCleanP]);
  if (synced1?.wordless) return wordless;
  if (synced1) {
    const best = hasWords(synced1) ? synced1 : await Promise.race([wordsP, late()]);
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
  const synced2 =
    (await first([backendP], [fuzzyP, fuzzyCleanP])) ?? (await first([], [titleOnlyP]));
  if (synced2?.wordless) return wordless;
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
    (isCalledWordless(track) ? WORDLESS : null);
  return { text, words: wordsP };
}

/**
 * One question of the listener's own search for other texts, asked once however often the button is
 * pressed. Rejects when the server gives no answer, and then the next press asks again.
 */
function askOnce<T>(track: Track, what: string, ask: (asked: Asked) => Promise<T>): Promise<T> {
  const { searchArtist, cleanTitle, sure } = searchNames(track);
  // The text of a sped up song was made for a longer one.
  const seconds = track.duration > 0 && !isRepaced(track) ? track.duration / 1000 : undefined;
  return queryClient.fetchQuery({
    queryKey: ['lyrics', what, track.urn, searchArtist, cleanTitle],
    queryFn: () => ask({ artist: searchArtist, title: cleanTitle, seconds, sure }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
}

/** The timed texts lrclib has for a track, with the lengths of the recordings they belong to. */
export const versionsFor = (track: Track): Promise<LyricsVersion[]> =>
  askOnce(track, 'versions', lrclibVersions);

function readable(track: Track, texts: (LyricsResult | null)[]): LyricsResult[] {
  const { searchTitle } = searchNames(track);
  return texts.filter(
    (text): text is LyricsResult =>
      !!text && richness(text) > 0 && !isTranscribed(text, searchTitle),
  );
}

/**
 * Every text the servers have for a track, each answer as it comes. For a listener who asked for a
 * better one: a track that is only played takes the first text that will do.
 */
export function askEverywhere(track: Track): Promise<LyricsResult[]>[] {
  const answers: Promise<(LyricsResult | null)[]>[] = [
    versionsFor(track).then((texts) => texts.slice(0, 6)),
    askOnce(track, 'words', async (asked) => {
      const text = await findWords(asked);
      if (text === undefined) throw new Error('the word server gave no answer');
      return [text];
    }),
    askOnce(track, 'known', async () => [await getLyricsByTrack(track.urn)]),
    askOnce(track, 'manual', async ({ artist, title, seconds = 0 }) => [
      await searchLyricsManual(artist, title, seconds * 1000),
    ]),
  ];
  return answers.map((answer) => answer.then((texts) => readable(track, texts)).catch(() => []));
}

/** Texts found by the title alone, for a listener who was shown the wrong ones. */
export async function askByTitle(track: Track) {
  const { own, others } = await askOnce(track, 'title', lrclibByTitle);
  return { own: readable(track, own), others: readable(track, others) };
}

/**
 * Shows a better text in place of the stored one. A shift the listener has set was made for the old
 * text, so it is carried over; when that cannot be done, the old one stays.
 */
function offer(track: Track, stored: LyricsResult, found: LyricsResult) {
  const asked = { askedAt: Date.now(), search: SEARCH };
  // The words of the stored text were heard in the song: another one is of another song.
  if (stored.voice?.lines && !sameWords(stored, found)) {
    void noteLyrics(track.urn, asked);
    return;
  }
  // What an earlier search took for the song and has nothing in common with it.
  const wrong = found.wordless || (stored.search !== SEARCH && !sameWords(stored, found));
  const { overrides, setOverride } = useTrackOverridesStore.getState();
  if (wrong) setOverride(track.urn, { lyricsOffset: undefined, lyricsPace: undefined });
  const { lyricsOffset: mine, lyricsPace } = (!wrong && overrides[track.urn]) || {};
  const mark = mine === undefined ? null : { shift: mine, pace: lyricsPace ?? 1 };
  const by = mark && stored.synced && found.synced ? relate(found.synced, stored.synced) : null;
  if ((!wrong && richness(found) <= richness(stored)) || (mark && !by && found.synced)) {
    void noteLyrics(track.urn, asked);
    return;
  }
  if (mark && by) {
    const { shift, pace } = placeThrough(by, mark);
    // A mark that said nothing about the pace still says nothing.
    const told = lyricsPace !== undefined || pace !== 1;
    setOverride(track.urn, { lyricsOffset: shift, lyricsPace: told ? pace : undefined });
  }
  const better = { ...found, ...asked };
  void rememberLyrics(track.urn, better);
  queryClient.setQueryData(lyricsQueryKey(track), better);
}

/** The stored text. One without real times counts as untimed, whatever was made of it. */
async function storedText(track: Track): Promise<LyricsResult | null> {
  const kept = await getOfflineLyrics(track.urn);
  const text = kept && withoutPreface(kept);
  if (!text?.synced?.length) return text;
  if (timedLines(text.synced)) return { ...text, synced: withSingleQuotes(text.synced) };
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
  // The search is not over yet: when the app is closed meanwhile, the next play asks again.
  await noteLyrics(track.urn, { askedAt: 0 });
  const late = await words;
  // No answer is not a "no" either.
  if (late === undefined) return;
  const now = late && (await storedText(track));
  if (now && !now.chosen && !isTranscribed(late, searchNames(track).searchTitle))
    offer(track, now, late);
  else await noteLyrics(track.urn, { askedAt: Date.now() });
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
