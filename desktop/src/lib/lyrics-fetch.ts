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
import { fitsLength, placeThrough, relate } from './lyrics-agree';
import {
  canImprove,
  hasWords,
  isRichest,
  isTranscribed,
  richness,
  SEARCH,
  sameWords,
  timedLines,
  withoutCredits,
  withoutPreface,
} from './lyrics-pick';
import { findWordLyrics, isPaused } from './lyricsplus';
import { getOfflineLyrics, noteLyrics, rememberLyrics } from './offline-index';
import { queryClient } from './query-client';
import { type SongNames, withoutArtist } from './same-song';
import { bareTitle, gluedNames } from './song-name';
import { soon } from './soon';
import { getArtistDisplay, getSong, isArtistKnown } from './track-display';
import { isCalledWordless, isRepaced } from './track-variants';
import { withPlainSigns } from './word-lines';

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
  const cleanTitle = withoutArtist(bareTitle(title), name);
  return {
    // Only the name of an account is written together; "OutKast" is spelled that way.
    searchArtist: sure ? name : normalizeArtistName(name),
    searchTitle: title,
    cleanTitle,
    sure,
    /** What else the song may be called; nobody but the title says so. */
    glued: sure ? null : gluedNames(cleanTitle),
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
  const sections = await soon(
    other.catch(() => null),
    null,
    SECTIONS_WAIT_MS,
  );
  return { ...found, synced: nameSingers(synced, sections?.plain ?? null) };
}

type Asked = SongNames & { artist: string };

/** How long a text with the time of its lines waits for one with the time of its words. */
const WORDS_WAIT_MS = 1_800;

/**
 * How long the servers have to know the song by its exact name, and how long in all. They answer in
 * a second; one that is silent must not keep the song from being recognised by its words.
 */
const EXACT_WAIT_MS = 2_500;
const SEARCH_WAIT_MS = 6_000;

/** Pause before the word server is asked again after it gave no answer. */
const ASK_AGAIN_MS = 4_000;

/**
 * The text with word times, asked for by the names of the track and then by the names lrclib has.
 * Undefined when the server gave no answer at all: that says nothing about the song.
 */
async function askForWords(asked: Asked, glued: SongNames | null) {
  const ask = (song: typeof asked) =>
    findWordLyrics(song).catch(async () => {
      if (isPaused()) return undefined;
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
      return findWordLyrics(song).catch(() => undefined);
    });
  const own = await ask(asked);
  if (own?.synced) return own;
  let best = own;
  const others = asked.seconds ? await lrclibNames(asked) : [];
  for (const { title, artist = asked.artist } of glued ? [glued, ...others] : others) {
    const found = await ask({ ...asked, title, artist });
    if (found?.synced) return found;
    best ??= found;
  }
  return best;
}

/** The same; where that server has no words for the song, lrclib may have them. */
async function findWords(asked: Asked, glued: SongNames | null) {
  const found = await askForWords(asked, glued);
  if (hasWords(found)) return found;
  const rough = await lrclibSearch(asked);
  return hasWords(rough) ? rough : found;
}

interface Found {
  /** The best text at hand. */
  text: LyricsResult | null;
  /** The text with word times, or any at all when there is none; it may still be on its way. */
  words: Promise<LyricsResult | null | undefined>;
}

/** The richest text the network has. `words` false leaves the word server alone. */
async function findLyrics(track: Track, words: boolean): Promise<Found> {
  const wordless: Found = { text: WORDLESS, words: Promise.resolve(null) };
  // The servers would give it the text of the song it was made of.
  if (isCalledWordless(track)) return wordless;
  const { searchArtist, searchTitle, cleanTitle, sure, glued } = searchNames(track);
  const durationSec = track.duration > 0 ? track.duration / 1000 : undefined;
  const titleCleaned = cleanTitle !== searchTitle; // did stripping change anything?
  // A sped up song is shorter than the one its text was made for: the length would only mislead.
  const repaced = isRepaced(track);
  const length = repaced ? undefined : durationSec;
  const asked = { artist: searchArtist, title: cleanTitle, seconds: durationSec, sure, repaced };
  const readable = (text: LyricsResult) => !isTranscribed(text, searchTitle);

  // Round 1: words, backend by URN, lrclib exact-match (full title + cleaned title), all at once.
  const wordsP = words ? findWords({ ...asked, seconds: length }, glued) : Promise.resolve(null);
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
  // Only a song that is being looked at is in a hurry; a library that is being saved is not.
  const nothingBy = (ms: number) =>
    new Promise<null>((resolve) => words && setTimeout(resolve, ms, null));
  const [exactEnd, end] = [nothingBy(EXACT_WAIT_MS), nothingBy(SEARCH_WAIT_MS)];
  /** For a song without words the other servers have those of its vocal remix, or of any song. */
  const first = async (
    others: Promise<LyricsResult | null>[],
    lrclib: typeof others,
    until = end,
  ) => {
    const texts = firstSynced([...others, ...lrclib], readable);
    const found = await Promise.race([texts, wordsFirst, until]);
    const known = found && (await soon(firstSynced(lrclib), null, WORDS_WAIT_MS));
    if (!known || known.wordless) return known || found;
    const isBetter = richness(known) > richness(found) || fitsLength(length, known, found);
    return readable(known) && isBetter ? known : found;
  };
  const synced1 = await first([urnP], [lrcP, lrcCleanP], exactEnd);
  if (synced1?.wordless) return wordless;
  if (synced1) {
    const best = isRichest(synced1) ? synced1 : await soon(wordsP, null, WORDS_WAIT_MS);
    const isBetter = best && richness(best) > richness(synced1) && readable(best);
    return done(isBetter && !fitsLength(length, synced1, best) ? best : synced1);
  }

  // Round 2: backend fuzzy + lrclib fuzzy — full title + cleaned title + title-only
  const backendP = repaced
    ? searchLyricsManual(searchArtist, cleanTitle)
    : searchLyricsManual(searchArtist, searchTitle, track.duration);
  const fuzzyP = lrclibSearch({ ...asked, title: searchTitle });
  const fuzzyCleanP = titleCleaned ? lrclibSearch(asked) : Promise.resolve(null);
  const gluedP = glued ? lrclibSearch({ ...asked, ...glued, sure: true }) : Promise.resolve(null);
  // Title-only catches tracks where the artist's name is still wrong or unknown. It says less, so it
  // never goes before an answer that knows the artist.
  const titleOnlyP = lrclibSearch(asked, true);
  const synced2 =
    (await first([backendP, urnP], [fuzzyP, fuzzyCleanP, gluedP, lrcP, lrcCleanP])) ??
    (await first([], [titleOnlyP]));
  if (synced2?.wordless) return wordless;
  if (synced2) return done(synced2);

  // Nothing is timed: the best plain text, and one in the wrong letters after all others.
  const answers = [fuzzyP, fuzzyCleanP, gluedP, titleOnlyP, backendP, lrcP, lrcCleanP, urnP].map(
    (p) => p.catch(() => null),
  );
  const all = await Promise.all(answers.map((answer) => Promise.race([answer, end])));
  const text =
    all.find((found) => found?.plain && readable(found)) ??
    all.find((found) => found?.synced?.length) ??
    all.find((found) => found?.plain) ??
    null;
  if (text) return { text, words: wordsP };
  return { text, words: firstSynced(answers, readable).then((late) => late ?? wordsP) };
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
      const text = await findWords(asked, searchNames(track).glued);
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
  const { glued } = searchNames(track);
  const answers = await askOnce(track, 'title', (asked) =>
    Promise.all([asked, ...(glued ? [{ ...asked, ...glued }] : [])].map(lrclibByTitle)),
  );
  return {
    own: readable(
      track,
      answers.flatMap(({ own }) => own),
    ),
    others: readable(
      track,
      answers.flatMap(({ others }) => others),
    ),
  };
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
  const length = track.duration > 0 && !isRepaced(track) ? track.duration / 1000 : undefined;
  const isBetter = richness(found) > richness(stored) || fitsLength(length, found, stored);
  const stays = !isBetter || fitsLength(length, stored, found);
  if ((!wrong && stays) || (mark && !by && found.synced)) {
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
  if (timedLines(text.synced)) {
    const { title } = getSong(track);
    const synced = withoutCredits(withPlainSigns(text.synced), title);
    const { voice } = text;
    if (!voice?.lines) return { ...text, synced };
    return { ...text, synced, voice: { ...voice, lines: withoutCredits(voice.lines, title) } };
  }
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

/** Shows the text that came late, in place of the one that is there or where there was none. */
async function awaitWords(track: Track, words: Found['words']) {
  // The search is not over yet: when the app is closed meanwhile, the next play asks again.
  await noteLyrics(track.urn, { askedAt: 0 });
  const late = await words;
  // No answer is not a "no" either.
  if (late === undefined) return;
  const now = late && (await storedText(track));
  if (late && !isTranscribed(late, searchNames(track).searchTitle)) {
    if (!now) {
      const text = { ...late, search: SEARCH, askedAt: Date.now() };
      void rememberLyrics(track.urn, text);
      queryClient.setQueryData(lyricsQueryKey(track), text);
      return;
    }
    if (!now.chosen) return offer(track, now, late);
  }
  await noteLyrics(track.urn, { askedAt: Date.now() });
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
  const late = words ? soon(found.words, null, WORDS_WAIT_MS) : found.words;
  const best = found.text ?? (await late);
  if (!best) {
    if (words) inBackground(track, awaitWords(track, found.words));
    return null;
  }
  const text: LyricsResult = { ...best, search: SEARCH };
  void rememberLyrics(track.urn, words ? { ...text, askedAt: Date.now() } : text);
  if (words && !isRichest(text)) inBackground(track, awaitWords(track, found.words));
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
