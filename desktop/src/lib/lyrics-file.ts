import type { LyricLine, TimedLyricWord } from './lyric-timing.ts';

/** A word is not held longer than this: what follows it is a pause. */
const WORD_SECS = 1;

/** A line or a word of the file, in milliseconds from the start of the song. */
interface Entry {
  text: string;
  start: number;
  end?: number;
  words: Entry[];
}

/** One value of the file: bare, or in quotes of either kind. */
function unquote(raw: string): string {
  const text = raw.trim();
  if (text.startsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  if (!text.startsWith('"')) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(1, -1);
  }
}

function read(file: string): Entry[] {
  const lines: Entry[] = [];
  let depth = -1;
  let entry: Entry | undefined;
  for (const row of file
    .slice(file.search(/^lines:/m))
    .split(/\r?\n/)
    .slice(1)) {
    const [, indent, item, key, value] = /^( *)(- )?(\w+): ?(.*)$/.exec(row) ?? [];
    if (!key) continue;
    const level = indent.length + (item ? 2 : 0);
    // The same text without times follows the lines.
    if (level === 0) break;
    if (depth < 0) depth = level;
    const line = lines[lines.length - 1];
    if (item) {
      entry = { text: '', start: Number.NaN, words: [] };
      (level === depth ? lines : line.words).push(entry);
    } else if (level === depth) entry = line;
    if (!entry) continue;
    if (key === 'text') entry.text = unquote(value);
    else if (key === 'start_ms') entry.start = Number(value);
    else if (key === 'end_ms') entry.end = Number(value);
  }
  return lines;
}

/**
 * The lines of a "lyricsfile", in which lrclib keeps the time of every word. It is YAML, of which
 * only this shape is read:
 *
 *     lines:
 *     - text: first line
 *       start_ms: 8440
 *       end_ms: 11624
 *       words:
 *       - text: 'first '
 *         start_ms: 8440
 */
export function parseLyricsFile(file: string): LyricLine[] {
  return read(file).flatMap(({ text, start, end = Number.POSITIVE_INFINITY, words }) => {
    if (!Number.isFinite(start)) return [];
    const line: LyricLine = { time: start / 1000, text: text.trim() };
    const timed = words.map((word, i): TimedLyricWord => {
      const from = (word.start - start) / 1000;
      const to = ((word.end ?? words[i + 1]?.start ?? end) - start) / 1000;
      return { text: word.text, start: from, end: Math.max(from, Math.min(to, from + WORD_SECS)) };
    });
    const said = words.map((word) => word.text).join('');
    const inOrder = timed.every((word, i) => word.start >= (timed[i - 1]?.start ?? 0));
    return timed.length && inOrder && said.trim() === line.text ? { ...line, words: timed } : line;
  });
}
