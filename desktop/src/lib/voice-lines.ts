/** Makes the lines of a text ready for the model that hears the voice, and timed lines of its answer. */
import { MARK, nameSingers, SECTION, TIMES } from './lyric-lines.ts';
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

/** The lines where they are sung in the recording that was heard. */
export function heardLines(
  sung: SungLine[],
  { pace, lines, again }: VoicePlace,
  text: Text,
): LyricLine[] {
  const out: LyricLine[] = [];
  let quietFrom = 0;
  const known = lines.flatMap((heard, i) => (heard ? [{ heard, ...sung[i] }] : []));
  // The times of the text say nothing about a line that it does not have there.
  const more = again.map((heard) => ({ heard, ...sung[heard.line], words: undefined }));
  const all = [...known, ...more].sort((a, b) => a.heard.time - b.heard.time);
  for (const [i, { heard, text, words: own, singer }] of all.entries()) {
    // Word times that came with the text are better than those that were heard, once in their place.
    const words = own?.map(({ text, start, end }) => ({
      text,
      start: start * pace,
      end: end === undefined ? undefined : end * pace,
    }));
    const line: LyricLine = { time: words ? heard.byText : heard.time, text, singer };
    const until = (all[i + 1]?.heard.time ?? Number.POSITIVE_INFINITY) - heard.time;
    if (words ?? heard.words.length) line.words = words ?? readApart(heard.words, until);
    if (out.length && line.time - quietFrom >= BREAK_SECS) out.push({ time: quietFrom, text: '' });
    out.push(line);
    const last = line.words?.[line.words.length - 1];
    quietFrom = line.time + (last ? (last.end ?? last.start) : LINE_SECS);
  }
  return text.synced?.length ? out : nameSingers(out, text.plain);
}

/** A place set by hand this close to the heard one means that very place. */
export const SAME_PLACE_SECS = 1.5;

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
