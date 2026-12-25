/** How a text is laid out: who sings a line, what is sung behind it, and when each part is lit. */
import { flowsBackwards, type LyricWord, sungWords, weight } from './lyric-motion.ts';
import type { LyricLine } from './lyric-timing.ts';

/** An instrumental break at least this long gets countdown dots. */
export const GAP_MIN_SECS = 3;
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
  /** The word times come from the source. */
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

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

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
    else if (letters(row)) known.push({ key: letters(row), singer });
  }
  let at = 0;
  let met = 0;
  let sung = 0;
  let last: string | undefined;
  const named = lines.map((line) => {
    const key = letters(line.text);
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

/** How long a line is sung: a silence after it must not slow its light down. */
const sungSecs = (load: number, slot: number) => Math.max(0.4, Math.min(slot, 0.6 + load * 0.3));

const loadOf = (text: string) => text.split(/\s+/).reduce((sum, word) => sum + weight(word), 0);

/**
 * Only the start of the line is known. The words in brackets are another voice: they are sung over
 * the line from the place where they stand in it, and those at its end over its last words, not
 * after it.
 */
function partsOfText(pieces: Piece[], slot: number): { lead: LyricPart; behind: LyricPart[] } {
  const lead = pieces.filter((piece) => !piece.behind);
  const text = lead.map((piece) => piece.text).join(' ');
  const total = loadOf(text);
  const secs = sungSecs(total, slot);
  const behind: LyricPart[] = [];
  let before = 0;
  for (const piece of pieces) {
    if (!piece.behind) {
      before += loadOf(piece.text);
      continue;
    }
    const length = Math.min(secs, sungSecs(loadOf(piece.text), slot));
    const start = Math.min((before / total) * secs, secs - length);
    behind.push({ text: piece.text, start, end: start + length, words: [] });
  }
  return { lead: { text, start: 0, end: secs, words: [] }, behind };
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
  for (const line of lines) {
    if (!Number.isFinite(line.time)) continue;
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
      pieces.every((piece) => piece.behind) &&
      above?.pieces.some((piece) => !piece.behind) &&
      line.time - above.line.time < BEHIND_SECS
    ) {
      above.echoes.push(line);
      continue;
    }
    rows.push({ line, text, pieces, singer: line.singer ?? mark?.[1] ?? section, echoes: [] });
  }

  // Whoever sings first stands on the left, and so do all of them together.
  const [, ...others] = new Set(
    rows.flatMap(({ singer }) => (singer && !TOGETHER.test(singer) ? [singer] : [])),
  );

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
    const slot = (echoes[0]?.time ?? end) - line.time;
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
      parts = partsOfText(alone ? pieces.map((p) => ({ ...p, behind: false })) : pieces, slot);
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
      parts.behind.push({
        text: words,
        start,
        end: start + sungSecs(loadOf(words), until),
        words: [],
      });
    }
    out.push({
      time: line.time,
      end,
      gap: false,
      ...parts,
      side: singer && others.includes(singer) ? 'right' : 'left',
      timed: !!line.words,
      backwards: flowsBackwards(text),
    });
  }
  return out;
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
