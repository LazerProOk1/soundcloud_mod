import type { LyricsSource } from './lyrics.ts';
import { placeThrough, type Relation, relate } from './lyrics-agree.ts';
import { titleKey } from './same-song.ts';

/** Lengths this close are of one recording. */
const SAME_LENGTH_SECS = 1;

/**
 * Synced before plain, then closest in length, and of those as close one with the time of its words;
 * null when nothing is within `maxDiff`.
 */
export function pickByDuration<
  T extends { duration: number; syncedLyrics: string | null; hasWordSync?: boolean },
>(list: T[], durationSec: number | undefined, maxDiff: number, looseFallback: boolean): T | null {
  if (!list.length) return null;
  if (durationSec == null || durationSec <= 0) {
    return list.find((t) => t.syncedLyrics) ?? list[0];
  }
  const diff = (t: T) => (t.duration > 0 ? Math.abs(t.duration - durationSec) : Infinity);
  const near = list.filter((t) => diff(t) <= maxDiff).sort((a, b) => diff(a) - diff(b));
  if (near.length === 0)
    return looseFallback ? (list.find((t) => t.syncedLyrics) ?? list[0]) : null;
  const best = near.find((t) => t.syncedLyrics);
  if (!best) return near[0];
  const reach = diff(best) + SAME_LENGTH_SECS;
  return near.find((t) => t.hasWordSync && t.syncedLyrics && diff(t) <= reach) ?? best;
}

/** Whether two timed texts are copies of one: as many lines, and the ends at the same times. */
export function sameTimes(a: { time: number }[], b: { time: number }[]): boolean {
  const near = (i: number) => Math.abs(a[i].time - b[i].time) < 0.05;
  return a.length > 0 && a.length === b.length && near(0) && near(a.length - 1);
}

/** Nobody holds every word for so long: a few lines were spread over the whole song. */
const SPREAD_SECS = 1.2;

function isSpread(lines: { words?: { start: number; end?: number }[] }[]): boolean {
  const lasts = lines
    .flatMap(({ words = [] }) => words.map(({ start, end = start }) => end - start))
    .sort((a, b) => a - b);
  return lasts[lasts.length >> 1] > SPREAD_SECS;
}

/** Letters in a second that no rapper says: twenty long lines were put within four seconds. */
const CRAMMED = 45;

function isCrammed(lines: { time: number; text?: string }[]): boolean {
  const rates = lines
    .filter(({ text }) => text?.trim())
    .flatMap(({ time, text = '' }, i, sung) => {
      const letters = text.match(/\p{L}/gu)?.length ?? 0;
      // Two short shouts may well stand at one time.
      return sung[i + 1] && letters > 8 ? [letters / (sung[i + 1].time - time || 0.01)] : [];
    });
  return rates.filter((rate) => rate > CRAMMED).length > rates.length / 2;
}

/**
 * The lines when their times say something, otherwise null: a server that has no times for a song
 * puts every line at the very beginning.
 */
export const timedLines = <
  T extends { time: number; text?: string; words?: { start: number; end?: number }[] },
>(
  lines: T[] | null | undefined,
): T[] | null =>
  lines?.length &&
  (lines.length === 1 || lines[lines.length - 1].time > lines[0].time) &&
  !isSpread(lines) &&
  !isCrammed(lines)
    ? lines
    : null;

export interface Timed {
  plain: string | null;
  synced: { time: number; text: string; words?: unknown[] }[] | null;
  source?: LyricsSource;
}

/** Whether a text gives the time of the words, not only of the lines. */
export const hasWords = (text: Timed | null | undefined) =>
  !!text?.synced?.some((line) => line.words?.length);

/**
 * How much a text can show: words, words whose times come from lrclib and are only roughly right,
 * lines, no times at all, nothing.
 */
export function richness(text: Timed | null | undefined): number {
  if (hasWords(text)) return text?.source === 'lrclib' ? 3 : 4;
  if (text?.synced?.length) return 2;
  return text?.plain ? 1 : 0;
}

/** Whether no server can have a better text. */
export const isRichest = (text: Timed | null | undefined) => richness(text) === 4;

/** How far a place can be trusted: `guess` only fits better than the rest, `likely` needs an ear. */
export type Trust = 'guess' | 'likely' | 'sure';

/** Where the voice puts a text: a line is heard at `time * pace + shift`. */
export interface Place extends Relation {
  score: number;
  trust: Trust;
}

export interface Placed<T extends Timed = Timed> {
  text: T;
  /** Null when the voice says nothing about the text. */
  place: Place | null;
}

/** Lead at which one text with timed lines goes before another one that fits as well. */
const CLEARLY_BETTER = 1.5;

/** 0 for a place that is only a guess, or none. */
export const trusted = ({ place }: Placed) =>
  place ? (['guess', 'likely', 'sure'] as const).indexOf(place.trust) : 0;

/**
 * Whether a text found on the side is worth showing in place of the present one. The voice has to
 * agree with it first: words in the wrong place are worse than lines in the right one.
 */
export function fitsBetter(now: Placed, next: Placed): boolean {
  if (trusted(now) !== trusted(next)) return trusted(next) > trusted(now);
  if (!trusted(next)) return !now.text.synced?.length && !!next.text.synced?.length;
  const more = richness(next.text) - richness(now.text);
  const lead = (next.place?.score ?? 0) - (now.place?.score ?? 0);
  return more > 0 || (more === 0 && lead > CLEARLY_BETTER);
}

/** The place of a richer text the voice says nothing about: by the same lines of a placed one. */
export function placedAfter({ text: known, place }: Placed, text: Timed): Place | null {
  if (!place || place.trust === 'guess' || richness(text) <= richness(known)) return null;
  const by = relate(text.synced ?? [], known.synced ?? []);
  return by && { ...place, ...placeThrough(by, place) };
}

/** A line pressed at the moment it was sung: its own time in the text and the time it was heard at. */
export type Tap = [line: number, heard: number];

/** Marks closer than this say too little about the speed. */
const TAPS_APART_SECS = 15;
/** Time to find the line on the screen and get ready. */
const GET_READY_SECS = 4;

/** A mark near an earlier one corrects it. */
export const addTap = (taps: Tap[], tap: Tap): Tap[] => [
  ...taps.filter(([line]) => Math.abs(line - tap[0]) >= TAPS_APART_SECS),
  tap,
];

/** The place that goes through the marked lines: one gives the shift, more give the speed too. */
export function throughTaps(taps: Tap[], pace: number): { shift: number; pace: number } {
  const mean = (of: (tap: Tap) => number) =>
    taps.reduce((sum, tap) => sum + of(tap), 0) / taps.length;
  const [line, heard] = [mean((tap) => tap[0]), mean((tap) => tap[1])];
  const spread = mean((tap) => (tap[0] - line) ** 2);
  const slope = mean((tap) => (tap[0] - line) * (tap[1] - heard)) / spread;
  // Nobody sings twice as fast: one of the marks belongs to another line, the last one counts.
  const sane = slope > 0.5 && slope < 2;
  if (taps.length > 1 && !sane) return throughTaps(taps.slice(-1), pace);
  const own = sane ? slope : pace;
  return { shift: heard - line * own, pace: own };
}

/** The next line worth waiting for: one that is not sung at once and is far from the marked ones. */
export const lineToMark = (
  lines: { time: number; text: string }[],
  { shift, pace }: { shift: number; pace: number },
  now: number,
  taps: Tap[],
): number | undefined =>
  lines.find(
    ({ time, text }) =>
      text.trim() &&
      time * pace + shift > now + GET_READY_SECS &&
      taps.every(([line]) => Math.abs(line - time) >= TAPS_APART_SECS),
  )?.time;

/** Russian words in Latin letters under a Russian title: hard to read, for when nothing else is found. */
export function isTranscribed(text: Timed, title: string): boolean {
  const words = text.synced?.map((line) => line.text).join(' ') || text.plain || '';
  const share = (s: string) =>
    (s.match(/\p{Script=Cyrillic}/gu)?.length ?? 0) / (s.match(/\p{L}/gu)?.length || 1);
  return share(title) > 0.6 && share(words) < 0.1;
}

/** The words of two texts and how many of them are in both. */
function sharedWords(a: Timed, b: Timed) {
  const words = (text: Timed) => {
    const all = text.synced?.map((line) => line.text).join(' ') ?? text.plain ?? '';
    return new Set(all.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu));
  };
  const [mine, other] = [words(a), words(b)];
  return { mine, other, common: [...mine].filter((word) => other.has(word)).length };
}

/**
 * Whether two texts are the words of one song, whatever their times are. Words are compared, not
 * lines: every source breaks the lines in its own way. Two texts of one song share nine words in
 * ten, two songs hardly one.
 */
export function sameWords(a: Timed, b: Timed): boolean {
  const { mine, other, common } = sharedWords(a, b);
  return common > 0 && common >= Math.min(mine.size, other.size) * 0.4;
}

/** Two copies of a text with this many words in common differ in a comma. */
const SAME_TEXT = 0.9;

/** Whether two texts are one: a version with other verses is another text of the same song. */
export function sameText(a: Timed, b: Timed): boolean {
  const { mine, other, common } = sharedWords(a, b);
  return common > Math.max(mine.size, other.size) * SAME_TEXT;
}

/** A search that found no better text is repeated after this long. */
const LOOK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
/**
 * Texts of an earlier search are looked at once more: the first took other songs with a similar
 * title, the second gave up on the time of the words when the server was slow, the third took
 * another artist's song of the same name and length, the fourth gave words to songs without any, the
 * fifth took the text of another version for its words although there was one of the right length,
 * the sixth did not know that lrclib has the time of words too.
 */
export const SEARCH = 7;

/** Whether a stored text is worth another search. One the listener chose or aligned stays. */
export function canImprove(
  text: Timed & {
    chosen?: boolean;
    askedAt?: number;
    search?: number;
    wordless?: boolean;
    voice?: object;
  },
  now = Date.now(),
): boolean {
  // Where no voice was heard, no server knows better.
  if (text.chosen || (text.wordless && text.voice)) return false;
  if (text.search !== SEARCH) return true;
  return !isRichest(text) && now - (text.askedAt ?? 0) > LOOK_AGAIN_MS;
}

/**
 * Genius puts a description of the song before its words and cuts it short with "Read More". The
 * server that times such a text by the voice takes the description for the first line.
 */
const PREFACE = /^[\s\S]{0,1500}?(?:…|\.{3})\s*Read More\s*/;
/** A section title without the name of a singer. */
const BARE_TITLE = /^\[[^\]:]*\]$/;

/** The text without the description; null when there was nothing else in it. */
export function withoutPreface<T extends Timed>(text: T): T | null {
  const plain = text.plain?.replace(PREFACE, '') ?? null;
  const at = text.synced?.slice(0, 10).findIndex((line) => PREFACE.test(line.text)) ?? -1;
  let synced = text.synced;
  if (synced && at >= 0) {
    const { time, text: words } = synced[at];
    const rest = words.replace(PREFACE, '').trim();
    synced = synced.slice(at + 1);
    if (rest && !BARE_TITLE.test(rest)) synced.unshift({ time, text: rest });
  }
  if (plain === text.plain && synced === text.synced) return text;
  if (!synced?.length && !plainVerses(plain ?? '')) return null;
  return { ...text, plain, synced: synced?.length ? synced : null };
}

/** "Lyrics by: X", "作词 : X". */
const ROLE =
  /^((lyrics|music|composed|written|produced|arranged|mixed|mastered)\s+by|[作编]?[词曲]|制作人)\s*[:：]/i;
/** "Lyrics by Ava": the one who typed the words in. */
const TYPED = /^(Lyrics|Synced|Subtitles) by \p{Lu}\S*( \p{Lu}\S*)?$/u;

/** "Max Martin/Savan Kotecha/Peter Svensson": those who wrote the song. */
function areNames(line: string): boolean {
  const names = line.split('/');
  return (
    names.length > 1 &&
    names.every((name) => /^\p{Lu}.*\S$/u.test(name)) &&
    (names.length > 2 || names.every((name) => name.includes(' ')))
  );
}

/**
 * The lines without what some servers put before the first of them: "Title - Artist" and the names
 * of the authors, with times as if they were sung.
 */
export function withoutCredits<T extends { text: string }>(lines: T[], title: string): T[] {
  const isTitle = (line: string) =>
    line.split(/\s[-–—]\s/).some((part, _, { length }) => {
      return length === 2 && titleKey(part) === titleKey(title);
    });
  const isCredit = (line: string) =>
    ROLE.test(line) || TYPED.test(line) || areNames(line) || isTitle(line);
  const first = lines.findIndex(({ text }) => text.trim() && !isCredit(text.trim()));
  // An empty line at the top is a break in the song, not a credit.
  return lines.slice(0, first).some(({ text }) => text.trim()) ? lines.slice(first) : lines;
}

/** An untimed text without the section titles and the advertising that Genius leaves in it. */
export const plainVerses = (text: string) =>
  text
    .replace(/^[ \t]*\[[^\]\n]*\][ \t]*$/gm, '')
    .replace(/^\s*You might also like\s*$/gim, '')
    .replace(/\d*Embed\s*$/, '')
    .replace(/\n\s*\n\s*/g, '\n\n')
    .trim();
