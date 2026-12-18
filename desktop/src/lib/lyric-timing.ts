export interface TimedLyricWord {
  text: string;
  /** Seconds relative to the line so a user-applied offset moves every syllable with it. */
  start: number;
  end?: number;
}

export interface LyricLine {
  time: number;
  text: string;
  words?: TimedLyricWord[];
}

const seconds = (m: string, s: string, f: string) =>
  Number(s) < 60 ? Number(m) * 60 + Number(s) + Number(f.padEnd(3, '0')) / 1000 : NaN;

/** Both backend LRC and direct LRCLIB search use the same decoder.
 * Untimed text, including literal angle brackets, is never interpreted as markup. */
export function parseLRC(lrc: string): LyricLine[] {
  const rows: { time: number; body: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const m = raw.match(/^\[(\d+):(\d{2})\.(\d{1,3})\]\s*(.*)/);
    if (!m) continue;
    const time = seconds(m[1], m[2], m[3]);
    if (Number.isFinite(time)) rows.push({ time, body: m[4].trim() });
  }
  rows.sort((a, b) => a.time - b.time);
  return rows.map(({ time, body }, i) => {
    const tag = /<(\d+):(\d{2})\.(\d{1,3})>/g;
    const marks = [...body.matchAll(tag)];
    if (!marks.length) return { time, text: body };
    const text = body.replace(tag, '').trim();
    const plain = { time, text };
    if (marks[0].index !== 0) return plain;
    const words: TimedLyricWord[] = [];
    let last = -Infinity;
    for (let n = 0; n < marks.length; n++) {
      const match = marks[n];
      const at = seconds(match[1], match[2], match[3]);
      if (!Number.isFinite(at) || at < time || at <= last || at > (rows[i + 1]?.time ?? Infinity)) {
        return plain;
      }
      last = at;
      const start = at - time;
      const prev = words[words.length - 1];
      if (prev) prev.end = start;
      const slice = body.slice((match.index ?? 0) + match[0].length, marks[n + 1]?.index);
      if (slice) words.push({ text: slice, start });
    }
    return words.length ? { ...plain, words } : plain;
  });
}

/** A local file is used only while this track's lyrics panel is open. */
export async function readLocalLrc(file: Pick<Blob, 'size' | 'text'>): Promise<LyricLine[] | null> {
  if (file.size > 256 * 1024) return null;
  const rows = parseLRC((await file.text()).replace(/^\uFEFF/, ''));
  if (rows.length > 2000 || !rows.some((row) => row.text)) return null;
  return rows;
}

export function wordFill(word: TimedLyricWord, elapsed: number, reducedMotion: boolean): number {
  if (elapsed < word.start) return 0;
  if (reducedMotion || word.end === undefined || word.end <= word.start) return 1;
  return Math.min(1, (elapsed - word.start) / (word.end - word.start));
}
