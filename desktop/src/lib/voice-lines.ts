/** Makes the lines of a text ready for the model that hears the voice, and timed lines of its answer. */
import { cutAtBrackets, MARK, nameSingers, SECTION, TIMES } from './lyric-lines.ts';
import type { LyricLine, TimedLyricWord } from './lyric-timing.ts';
import { plainVerses, type Timed } from './lyrics-pick.ts';

/** Where the voice puts one of the texts it was asked about, see `voice/place.rs`. */
export interface VoicePlace {
  text: number;
  /** How many times longer the text lasts here than in the recording it was timed to. */
  pace: number;
  /** Null for a line that is not in this recording. */
  lines: (Heard | null)[];
  /** Lines sung once more, or in another order than in the text. */
  again: (Heard & { line: number })[];
}

interface Heard {
  time: number;
  /** Where the times of the text put the line. */
  byText: number;
  words: TimedLyricWord[];
}

/** A line as it is sung; one of an untimed text has no time. */
export type SungLine = Omit<LyricLine, 'time'> & { time: number | null };

/** A silence this long between two lines is a break. */
const BREAK_SECS = 4;
/** How long a line lasts whose words were not heard. */
const LINE_SECS = 4;

type Text = Timed & { synced: LyricLine[] | null };

/** What is sung in a text, without section titles, names of singers and notes for the reader. */
export function sungLines({ synced, plain }: Text): SungLine[] {
  const lines: SungLine[] = synced?.length
    ? synced
    : plainVerses(plain ?? '')
        .split(/\r?\n/)
        .map((text) => ({ text, time: null }));
  const sung: SungLine[] = [];
  let section: string | undefined;
  for (const line of lines) {
    const title = SECTION.exec(line.text);
    if (title) {
      section = title[2]?.trim() ?? section;
      continue;
    }
    const mark = line.words ? null : MARK.exec(line.text);
    const text = line.text
      .slice(mark?.[0].length ?? 0)
      .replace(TIMES, ' ')
      .trim();
    if (text) sung.push({ ...line, text, singer: line.singer ?? mark?.[1] ?? section });
  }
  return sung;
}

/** A word of a line; `at` are its start and end, where they are known. */
interface Token {
  text: string;
  /** It stands in brackets: another voice, which may sing at the same time. */
  echo: boolean;
  at?: [start: number, end: number];
}

/** What the model can read at all; Japanese, for one, it cannot. */
const READABLE = /[\p{Script=Latin}\p{Script=Cyrillic}\p{N}]/u;
/** How long a word is read that nobody heard: so much, and so much more for each letter. */
const WORD_SECS = 0.09;
const SIGN_SECS = 0.055;
/** With less than this part of it a word only flashes. */
const HASTY = 0.6;

const signsOf = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
const toSing = (tokens: Token[]) =>
  tokens.reduce((sum, { text }) => sum + WORD_SECS + SIGN_SECS * signsOf(text), 0);

/** The words of a line. Those that were not heard come glued to the one before them. */
function tokensOf(words: TimedLyricWord[]): Token[] {
  const tokens: Token[] = [];
  let echo = false;
  for (const { text, start, end = start } of words) {
    for (const [i, part] of (text.match(/\S+\s*/g) ?? [text]).entries()) {
      if (part.includes('(')) echo = true;
      const last = tokens[tokens.length - 1];
      const at: Token['at'] = i === 0 && end > start ? [start, end] : undefined;
      // A dash goes with the word before it, and so does what the model cannot read.
      if (!at && last?.echo === echo && !READABLE.test(part)) last.text += part;
      else tokens.push({ text: part, echo, at });
      if (part.includes(')')) echo = false;
    }
  }
  return tokens;
}

/** Puts words one after another, from `from` on. */
function sing(tokens: Token[], from: number, pace: number) {
  let end = from;
  for (const token of tokens) {
    const start = end;
    end += toSing([token]) * pace;
    token.at = [start, end];
  }
}

/** How fast words are read that have so many seconds: a little faster where there are too few. */
const paceFor = (tokens: Token[], secs: number) =>
  Math.max(HASTY, Math.min(1, secs / toSing(tokens)));

/** The pieces of `tokens` whose times are not known, each with what stands around it. */
function* unheard(tokens: Token[]) {
  for (let i = 0, next = 0; i < tokens.length; i = next + 1) {
    next = i;
    while (tokens[next] && !tokens[next].at && tokens[next].echo === tokens[i].echo) next++;
    const after = tokens[next]?.echo === tokens[i].echo ? tokens[next].at : undefined;
    if (next > i) yield { run: tokens.slice(i, next), before: tokens[i - 1], after };
    if (tokens[next] && !tokens[next].at) next--;
  }
}

/**
 * Gives a time to every word of a line, of which only some were heard. The others are sung after the
 * word before them, at the speed they are read, till the next line begins at `until`. `known` are
 * the words of the same line with the times that the text has for them.
 */
function readApart(
  words: TimedLyricWord[],
  until: number,
  known: TimedLyricWord[] = [],
): TimedLyricWord[] {
  const tokens = tokensOf(words);
  const own = tokensOf(known);
  const over = words[words.length - 1].end ?? 0;
  for (const { run, before, after } of unheard(tokens.filter(({ echo }) => !echo))) {
    const from = before?.at?.[1] ?? 0;
    if (after && before?.at && after[0] - from < toSing(run) * HASTY) {
      // No room at all: the model took their time for the word before them.
      const all = [before, ...run];
      sing(all, before.at[0], (after[0] - before.at[0]) / toSing(all));
    } else sing(run, from, paceFor(run, (after?.[0] ?? until) - from));
  }
  for (const [i, token] of tokens.entries()) {
    if (token.at) continue;
    if (own.length === tokens.length) token.at = own[i].at;
    else if (!READABLE.test(token.text)) token.at = [0, over];
  }
  for (const { run, before, after } of unheard(tokens)) {
    const to = after?.[0] ?? until;
    let from = before?.at?.[1] ?? 0;
    // Rather along with the last word of the line than over the next one.
    if (before?.at && !before.echo && !after)
      from = Math.min(from, Math.max(before.at[0], to - toSing(run)));
    sing(run, from, paceFor(run, to - from));
  }
  return tokens.map(({ text, at = [0, over] }) => ({ text, start: at[0], end: at[1] }));
}

/** A line may be sung this far from where its text says, the same as in `voice/place.rs`. */
const ASIDE_SECS = 1;
/** A heard word is lit this much longer than it sounds. */
const RINGS_SECS = 0.25;
/** A line needs so much time for each of its letters to be read at all. */
const LETTER_SECS = 0.05;

/** Letters to be read before the next line; an echo in brackets may well go on over it. */
function toRead(line: string): number {
  const pieces = cutAtBrackets(line);
  const own = pieces.filter((piece) => !piece.behind);
  return (own.length ? own : pieces).flatMap(({ text }) => text.match(/\p{L}/gu) ?? []).length;
}

/**
 * When each line lights up. One that was not heard has only the time of the text, set by hand, while
 * its neighbours stand where they are sung. It takes the place between them: before the line above is
 * over it would take the light from it, and after the line below it would never have any.
 */
function lightUp(lines: { heard: Heard; text: string; words?: TimedLyricWord[] }[]): number[] {
  const at = lines.map(({ heard, words }) => (words ? heard.byText : heard.time));
  const isUnheard = (i: number) => !!lines[i] && !lines[i].words && !lines[i].heard.words.length;
  for (let i = 0; i < lines.length; i++) {
    if (!isUnheard(i)) continue;
    let next = i + 1;
    while (isUnheard(next)) next++;
    const to = at[next] ?? Number.POSITIVE_INFINITY;
    const hurry = at[next - 1] < to ? 0 : to - lines[next].heard.byText;
    const first = at[i] + hurry;
    const above = lines[i - 1]?.heard.words ?? [];
    const over = above.length ? at[i - 1] + (above[above.length - 1].end ?? 0) - RINGS_SECS : first;
    const letters = lines.slice(i, next).reduce((sum, { text }) => sum + toRead(text), 0);
    const inTime = Math.max(over, to - letters * LETTER_SECS);
    const from = Math.min(Math.max(first, over), first + ASIDE_SECS, inTime, to);
    const squeeze = to < Number.POSITIVE_INFINITY && first < to ? (to - from) / (to - first) : 1;
    for (let k = i; k < next; k++) at[k] = from + (at[k] + hurry - first) * squeeze;
    i = next;
  }
  return at;
}

const atPace = (words: TimedLyricWord[], pace: number, shift: number): TimedLyricWord[] =>
  words.map(({ text, start, end }) => ({
    text,
    start: Math.max(0, start * pace + shift),
    end: end === undefined ? undefined : Math.max(0, end * pace + shift),
  }));

/** The lines where they are sung in the recording that was heard. */
export function heardLines(
  sung: SungLine[],
  { pace, lines, again }: VoicePlace,
  text: Text,
): LyricLine[] {
  const out: LyricLine[] = [];
  let quietFrom = 0;
  // Word times of a server that has them from musicians go before the heard ones; on lrclib anyone
  // can add them, and there the voice knows better.
  const isRough = text.source === 'lrclib';
  const inText = lines.flatMap((heard, i) => {
    if (!heard) return [];
    const { words: known, ...line } = sung[i];
    return [{ heard, ...line, known, words: isRough && heard.words.length ? undefined : known }];
  });
  const at = lightUp(inText);
  const placed = inText.map((line, i) => ({ ...line, time: at[i] }));
  // The times of the text say nothing about a line that it does not have there.
  const more = again.map((heard) => ({
    heard,
    ...sung[heard.line],
    time: heard.time,
    words: undefined,
    known: undefined,
  }));
  const all = [...placed, ...more].sort((a, b) => a.time - b.time);
  for (const [i, { heard, time, text, words, known, singer }] of all.entries()) {
    const line: LyricLine = { time, text, singer };
    const until = (all[i + 1]?.time ?? Number.POSITIVE_INFINITY) - time;
    if (words) line.words = atPace(words, pace, 0);
    else if (heard.words.length)
      line.words = readApart(heard.words, until, known && atPace(known, pace, heard.byText - time));
    if (out.length && line.time - quietFrom >= BREAK_SECS) out.push({ time: quietFrom, text: '' });
    out.push(line);
    const ends = line.words?.map(({ start, end = start }) => end) ?? [LINE_SECS];
    quietFrom = Math.max(quietFrom, line.time + Math.max(...ends));
  }
  return text.synced?.length ? out : nameSingers(out, text.plain);
}

/** A place set by hand this close to the heard one means that very place. */
const SAME_PLACE_SECS = 1.5;

/** Whether the listener has put the text where the voice is: told by a line in the middle. */
export function agrees(
  sung: SungLine[],
  { lines }: VoicePlace,
  mark: { shift: number; pace: number },
): boolean {
  const heard = sung.flatMap(({ time }, i) => {
    const place = lines[i];
    return place?.words.length && time !== null
      ? [Math.abs(time * mark.pace + mark.shift - place.time)]
      : [];
  });
  return heard.length > 0 && heard[heard.length >> 1] < SAME_PLACE_SECS;
}
