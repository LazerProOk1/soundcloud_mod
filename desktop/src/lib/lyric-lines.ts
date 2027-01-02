/** How a text is laid out: who sings a line, what is sung behind it, and when each part is lit. */
import { flowsBackwards, type LyricWord, sungWords, weight } from './lyric-motion.ts';
import type { LyricLine } from './lyric-timing.ts';
import { lettersOf } from './plain-text.ts';

/** An instrumental break at least this long gets countdown dots. */
export const GAP_MIN_SECS = 3;
/** A line without word times lights up so much earlier: on time it would seem late. */
export const LEAD_SECS = 0.15;
/** A line with word times takes its place so much before its voice. */
const EARLY_SECS = 0.3;
/** Words in brackets farther than this from the line before them stand on their own. */
const BEHIND_SECS = 10;

/** A piece of a line that is lit on its own; times are seconds from the line's start. */
export interface LyricPart {
  text: string;
  start: number;
  end: number;
  /** Empty when the source times only the line: then the part is lit as a whole. */
  words: LyricWord[];
}

export interface LyricItem {
  time: number;
  /** Start of the next item (Infinity for the last one). */
  end: number;
  gap: boolean;
  lead: LyricPart;
  /** Echoes and ad-libs, the words in brackets. */
  behind: LyricPart[];
  side: 'left' | 'right';
  /** It goes by words. */
  timed: boolean;
  backwards: boolean;
}

/* ── Brackets ─────────────────────────────────────────────────── */

/** "(x2)", "(2 раза)": notes for the reader, nobody sings them. */
export const TIMES = /[([]\s*(?:[xх×]\s*\d+|\d+\s*(?:[xх×]|раза?))\s*[)\]]/giu;

interface Piece {
  text: string;
  behind: boolean;
}

/** Cuts a line at its brackets; one that is never closed runs to the end of the line. */
export function cutAtBrackets(line: string): Piece[] {
  const text = line.replace(TIMES, ' ');
  const pieces: Piece[] = [];
  const add = (raw: string, behind: boolean) => {
    let clean = raw.replace(/\s+/g, ' ').trim();
    const lead = pieces.filter((piece) => !piece.behind).pop();
    if (!behind && lead) {
      // A comma after the brackets belongs to what stands before them.
      const mark = /^[,.;:!?…]+/.exec(clean)?.[0] ?? '';
      lead.text += mark;
      clean = clean.slice(mark.length).trim();
    }
    if (/[\p{L}\p{N}]/u.test(clean)) pieces.push({ text: clean, behind });
  };
  let at = 0;
  // The bracket was opened in the line above.
  const close = text.indexOf(')');
  const open = text.indexOf('(');
  if (close >= 0 && (open < 0 || close < open)) {
    add(text.slice(0, close), true);
    at = close + 1;
  }
  while (at < text.length) {
    const from = text.indexOf('(', at);
    if (from < 0) break;
    add(text.slice(at, from), false);
    const to = text.indexOf(')', from);
    add(text.slice(from + 1, to < 0 ? undefined : to), true);
    at = to < 0 ? text.length : to + 1;
  }
  add(text.slice(at), false);
  return pieces;
}

/** The same cut for words that have their own times. */
function cutWords(words: LyricWord[]): { lead: LyricWord[]; behind: LyricWord[][] } {
  const lead: LyricWord[] = [];
  const behind: LyricWord[][] = [];
  let open = false;
  for (const word of words) {
    const text = word.cells.map((cell) => cell.text).join('');
    if (text.includes('(')) {
      open = true;
      behind.push([]);
    }
    if (open) {
      const cells = word.cells
        .map((cell) => ({ ...cell, text: cell.text.replace(/[()]/g, '') }))
        .filter((cell) => cell.text);
      if (cells.length) behind[behind.length - 1].push({ ...word, cells });
    } else lead.push(word);
    if (text.includes(')')) open = false;
  }
  return { lead, behind: behind.filter((part) => part.length) };
}

/* ── Singers ──────────────────────────────────────────────────── */

/** "[Припев]", "[Verse 2: SZA]": the name of a section, with its singer or without. */
export const SECTION = /^\s*\[([^\]:]+)(?::\s*([^\]]+))?\]\s*$/;
/** Marks of karaoke files: "F: …", "v2: …", "男：…". */
export const MARK = /^\s*(v\d+|[MFD]|男|女|合)\s*[:：]\s*/;
const TOGETHER = /^(D|合)$|[&,+]|\b(both|all|and)\b|вместе|\sи\s/iu;

/**
 * Gives the lines of a timed text the singers that another text of the same song names in its
 * section titles ("[Куплет 2: Toxi$]"). Texts that do not match stay as they are.
 */
export function nameSingers(lines: LyricLine[], sections: string | null): LyricLine[] {
  if (!sections || !/\[[^\]:\n]+:[^\]\n]+\]/.test(sections)) return lines;
  const known: { key: string; singer?: string }[] = [];
  let singer: string | undefined;
  for (const row of sections.split(/\r?\n/)) {
    const title = SECTION.exec(row);
    if (title) singer = title[2]?.trim();
    else if (lettersOf(row)) known.push({ key: lettersOf(row), singer });
  }
  let at = 0;
  let met = 0;
  let sung = 0;
  let last: string | undefined;
  const named = lines.map((line) => {
    const key = lettersOf(line.text);
    if (!key) return line;
    sung++;
    // Not far ahead: a chorus must not carry the search to the end of the song.
    const near = known.slice(at, at + 14);
    const found = near.findIndex(
      (row) =>
        row.key === key || (key.length > 9 && (row.key.includes(key) || key.includes(row.key))),
    );
    if (found >= 0) {
      met++;
      last = near[found].singer;
      at += found + 1;
    }
    return last ? { ...line, singer: last } : line;
  });
  return met >= sung * 0.5 ? named : lines;
}

/* ── Layout ───────────────────────────────────────────────────── */

/**
 * How long a line is sung: a silence after it must not slow its light down. `rate` is what one unit
 * of load takes in this song, where other lines tell it.
 */
const sungSecs = (load: number, slot: number, rate?: number) =>
  Math.max(0.4, Math.min(slot, rate === undefined ? 0.6 + load * 0.3 : load * rate));

const loadOf = (text: string) => text.split(/\s+/).reduce((sum, word) => sum + weight(word), 0);

/**
 * Only the start of the line is known. The words in brackets are another voice, which sings when the
 * words before them are over: so it is in nearly every text with word times.
 */
function partsOfText(
  pieces: Piece[],
  slot: number,
  rate?: number,
): { lead: LyricPart; behind: LyricPart[] } {
  const loads = pieces.map((piece) => loadOf(piece.text));
  const total = loads.reduce((sum, load) => sum + load, 0);
  const secs = sungSecs(total, slot, rate);
  const byWord = rate !== undefined;
  const behind: LyricPart[] = [];
  const own: LyricPart[] = [];
  let at = 0;
  for (const [i, piece] of pieces.entries()) {
    const end = at + (loads[i] / total) * secs;
    (piece.behind ? behind : own).push(partOfLine(piece.text, at, end, byWord));
    at = end;
  }
  const lead: LyricPart = {
    text: own.map((part) => part.text).join(' '),
    start: own[0].start,
    end: own[own.length - 1].end,
    words: own.flatMap((part, i) => {
      const last = part.words.length - 1;
      const spaced = (word: LyricWord, n: number) =>
        n === last && i < own.length - 1 ? { ...word, space: true } : word;
      return part.words.map(spaced);
    }),
  };
  return { lead, behind };
}

/** A part of which only the time as a whole is known; its words share it by their length. */
const partOfLine = (text: string, start: number, end: number, byWord: boolean): LyricPart => ({
  text,
  start,
  end,
  words: byWord ? sungWords([{ text, start, end }]) : [],
});

/**
 * How fast the words of this text are sung; undefined when no line tells it. A text goes either by
 * words or by lines: a few lines without word times must not move in a way of their own.
 */
function rateOf(lines: LyricLine[]): number | undefined {
  const rates = lines.flatMap(({ text, words = [] }) => {
    const last = words[words.length - 1];
    return last?.end ? [(last.end - words[0].start) / loadOf(text)] : [];
  });
  return rates.sort((a, b) => a - b)[rates.length >> 1];
}

const partOfWords = (words: LyricWord[], byWord: boolean): LyricPart => ({
  text: words
    .map((word) => word.cells.map((cell) => cell.text).join('') + (word.space ? ' ' : ''))
    .join('')
    .trim(),
  start: words[0].start,
  end: words[words.length - 1].end,
  words: byWord ? words : [],
});

const delay = (word: LyricWord, secs: number): LyricWord => ({
  ...word,
  start: word.start + secs,
  end: word.end + secs,
  cells: word.cells.map((cell) => ({
    ...cell,
    start: cell.start + secs,
    end: cell.end === undefined ? undefined : cell.end + secs,
  })),
});

const endOf = ({ time, words = [] }: LyricLine) => {
  const last = words[words.length - 1];
  return time + (last?.end ?? last?.start ?? 0);
};

/**
 * Another voice while the line above goes on. Only one line has the light, and it would not come
 * back to that one. What is sung in brackets may well go on over the next line.
 */
const isInside = (line: LyricLine, above: LyricLine) => {
  const own = cutWords(sungWords(above.words ?? [])).lead;
  const last = own[own.length - 1];
  return (
    line.time === above.time ||
    (!!line.words?.length && !!last && endOf(line) <= above.time + last.start)
  );
};

/** Lines of a text as the page shows them, breaks included. */
export function layOutLyrics(lines: LyricLine[], byWord: boolean): LyricItem[] {
  type Row = {
    line: LyricLine;
    text: string;
    pieces: Piece[];
    singer?: string;
    echoes: LyricLine[];
  };
  const rows: Row[] = [];
  let section: string | undefined;
  const inOrder = lines
    .filter((line) => Number.isFinite(line.time))
    .sort((a, b) => a.time - b.time || endOf(b) - endOf(a));
  for (const line of inOrder) {
    const title = SECTION.exec(line.text);
    if (title) {
      section = title[2]?.trim() ?? section;
      continue;
    }
    const mark = line.words ? null : MARK.exec(line.text);
    const text = (mark ? line.text.slice(mark[0].length) : line.text).trim();
    const pieces = cutAtBrackets(text);
    const above = rows[rows.length - 1];
    if (
      pieces.length &&
      above?.pieces.some((piece) => !piece.behind) &&
      (isInside(line, above.line) ||
        (pieces.every((piece) => piece.behind) && line.time - above.line.time < BEHIND_SECS))
    ) {
      // Two singers of the same words need them once.
      if (line.time !== above.line.time || text !== above.text) above.echoes.push(line);
      continue;
    }
    rows.push({ line, text, pieces, singer: line.singer ?? mark?.[1] ?? section, echoes: [] });
  }

  // Whoever sings first stands on the left, and so do all of them together.
  const [, ...others] = new Set(
    rows.flatMap(({ singer }) => (singer && !TOGETHER.test(singer) ? [singer] : [])),
  );

  const rate = byWord ? rateOf(lines) : undefined;
  const out: LyricItem[] = [];
  const none: LyricPart = { text: '', start: 0, end: 0, words: [] };
  const gap = (time: number, end: number) =>
    out.push({
      time,
      end,
      gap: true,
      lead: none,
      behind: [],
      side: 'left',
      timed: false,
      backwards: false,
    });
  if (rows.length && rows[0].line.time >= GAP_MIN_SECS) gap(0, rows[0].line.time);
  for (const [i, { line, text, pieces, singer, echoes }] of rows.entries()) {
    const end = rows[i + 1]?.line.time ?? Number.POSITIVE_INFINITY;
    if (!pieces.length) {
      // An empty LRC line is an instrumental break; short ones are simply skipped, and a
      // trailing one has no end to count down to.
      if (Number.isFinite(end) && end - line.time >= GAP_MIN_SECS) gap(line.time, end);
      continue;
    }
    const slot = (echoes.find((echo) => echo.time > line.time)?.time ?? end) - line.time;
    let parts: { lead: LyricPart; behind: LyricPart[] };
    const words = line.words ? sungWords(line.words) : [];
    if (words.length) {
      const cut = cutWords(words);
      if (!cut.lead.length) cut.lead = cut.behind.splice(0).flat();
      parts = {
        lead: partOfWords(cut.lead, byWord),
        behind: cut.behind.map((part) => partOfWords(part, byWord)),
      };
    } else {
      // Nothing but brackets and no line above: this is the line itself.
      const alone = pieces.every((piece) => piece.behind);
      parts = partsOfText(
        alone ? pieces.map((p) => ({ ...p, behind: false })) : pieces,
        slot,
        rate,
      );
    }
    for (const [n, echo] of echoes.entries()) {
      const start = echo.time - line.time;
      const until = (echoes[n + 1]?.time ?? end) - echo.time;
      const own = echo.words ? sungWords(echo.words).map((word) => delay(word, start)) : [];
      if (own.length) {
        const cut = cutWords(own);
        parts.behind.push(partOfWords([...cut.behind.flat(), ...cut.lead], byWord));
        continue;
      }
      const words = cutAtBrackets(echo.text.trim())
        .map((piece) => piece.text)
        .join(' ');
      const length = sungSecs(loadOf(words), until, rate);
      parts.behind.push(partOfLine(words, start, start + length, rate !== undefined));
    }
    out.push({
      time: line.time,
      end,
      gap: false,
      ...parts,
      side: singer && others.includes(singer) ? 'right' : 'left',
      timed: !!line.words || rate !== undefined,
      backwards: flowsBackwards(text),
    });
  }
  return out;
}

/** When each row takes its place: before its voice, but not while the row above is still sung. */
export function arrivals(items: LyricItem[]): number[] {
  return items.map((item, i) => {
    const above = items[i - 1];
    if (item.gap) return item.time;
    if (!item.timed && !above?.timed) return item.time - LEAD_SECS;
    const sungTill = above?.gap ? above.end : above && above.time + above.lead.end;
    return Math.max(item.time - EARLY_SECS, Math.min(item.time, sungTill ?? 0));
  });
}

/** The same text at another start and pace: a re-upload that begins later or runs faster. */
export function retimeLyrics(lines: LyricLine[], shift: number, pace: number): LyricLine[] {
  return lines.map((line) => ({
    ...line,
    time: line.time * pace + shift,
    words: line.words?.map((word) => ({
      ...word,
      start: word.start * pace,
      end: word.end === undefined ? undefined : word.end * pace,
    })),
  }));
}
