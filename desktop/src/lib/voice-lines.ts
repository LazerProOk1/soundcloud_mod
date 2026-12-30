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

/** A word that was not heard takes at most this long, and at least that: so they do in timed texts. */
const UNHEARD_SECS = 0.3;
const HASTY_SECS = 0.15;
const READABLE = /[a-zа-яё]/iu;

/**
 * Words that were not heard come glued to the one before them. They are sung after it one by one,
 * till the next heard word or, at the end, over the beginning of the next line, which is `until`.
 * Those the model cannot read at all, such as Japanese ones, stay glued; in brackets they are
 * another voice, which sings along with the line.
 */
function readApart(words: TimedLyricWord[], until: number): TimedLyricWord[] {
  const end = words[words.length - 1]?.end;
  return words.flatMap((word, i) => {
    const [first, ...rest] = word.text.match(/\S+\s*/g) ?? [word.text];
    const unheard = rest.filter((part) => READABLE.test(part));
    if (!unheard.length) {
      const at = word.text.indexOf('(');
      if (!word.text.slice(0, Math.max(at, 0)).trim()) return [word];
      const behind = { text: word.text.slice(at), start: 0, end };
      return [{ ...word, text: word.text.slice(0, at) }, behind];
    }
    const out = [{ ...word, text: first }];
    const from = word.end ?? word.start;
    const next = words[i + 1]?.start;
    const room = ((next ?? until) - from) / unheard.length;
    const step = Math.min(UNHEARD_SECS, Math.max(next === undefined ? HASTY_SECS : 0, room));
    for (const part of rest) {
      const last = out[out.length - 1];
      // A number or a dash goes with the word before it.
      if (!READABLE.test(part)) last.text += part;
      else {
        const start = out.length === 1 ? from : (last.end ?? from);
        out.push({ text: part, start, end: start + step });
      }
    }
    return out;
  });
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

/** The lines where they are sung in the recording that was heard. */
export function heardLines(
  sung: SungLine[],
  { pace, lines, again }: VoicePlace,
  text: Text,
): LyricLine[] {
  const out: LyricLine[] = [];
  let quietFrom = 0;
  const inText = lines.flatMap((heard, i) => (heard ? [{ heard, ...sung[i] }] : []));
  const at = lightUp(inText);
  const known = inText.map((line, i) => ({ ...line, time: at[i] }));
  // The times of the text say nothing about a line that it does not have there.
  const more = again.map((heard) => ({
    heard,
    ...sung[heard.line],
    time: heard.time,
    words: undefined,
  }));
  const all = [...known, ...more].sort((a, b) => a.time - b.time);
  for (const [i, { heard, time, text, words: own, singer }] of all.entries()) {
    // Word times that came with the text are better than those that were heard, once in their place.
    const words = own?.map(({ text, start, end }) => ({
      text,
      start: start * pace,
      end: end === undefined ? undefined : end * pace,
    }));
    const line: LyricLine = { time, text, singer };
    const until = (all[i + 1]?.time ?? Number.POSITIVE_INFINITY) - time;
    if (words ?? heard.words.length) line.words = words ?? readApart(heard.words, until);
    if (out.length && line.time - quietFrom >= BREAK_SECS) out.push({ time: quietFrom, text: '' });
    out.push(line);
    const last = line.words?.[line.words.length - 1];
    quietFrom = Math.max(quietFrom, line.time + (last ? (last.end ?? last.start) : LINE_SECS));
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
