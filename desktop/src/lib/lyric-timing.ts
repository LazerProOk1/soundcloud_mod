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
  /** Who sings it, where a text of the song says so. */
  singer?: string;
}

function timestampMs(m: string, s: string, fraction = ''): number {
  const ms = (Number(m) * 60 + Number(s)) * 1000 + Number(fraction.padEnd(3, '0'));
  return Number(s) < 60 && Number.isSafeInteger(ms) ? ms : NaN;
}

function readBody(raw: string) {
  // Where a word ends and the next one begins at once, both marks say the same.
  const body = raw.replace(/(<\d+:\d{2}\.\d{1,3}>)(\s*)\1/g, '$2$1');
  const tag = /<(\d+):(\d{2})\.(\d{1,3})>/g;
  const marks = [...body.matchAll(tag)];
  if (!marks.length) return { text: body };
  const text = body.replace(tag, '').trim();
  if (marks[0].index !== 0) return { text };
  const syllables: { at: number; text: string }[] = [];
  for (const [i, match] of marks.entries()) {
    const at = timestampMs(match[1], match[2], match[3]);
    if (!Number.isFinite(at) || (i > 0 && at <= syllables[i - 1].at)) return { text };
    syllables.push({
      at,
      text: body.slice(match.index + match[0].length, marks[i + 1]?.index),
    });
  }
  // The end of the last word may be later than the start of the next line, a word may not.
  const lastWordAt = Math.max(...syllables.filter((s) => s.text.trim()).map((s) => s.at));
  return { text, syllables, lastWordAt };
}

/** Texts typed on an Asian keyboard have wide brackets: "（" is not "(". */
export const plainBrackets = (text: string) =>
  text.replace(/\s*（\s*/g, ' (').replace(/\s*）/g, ')');

/** Both backend LRC and direct LRCLIB search use the same decoder.
 * Untimed text, including literal angle brackets, is never interpreted as markup. */
export function parseLRC(lrc: string, maxRows = Infinity): LyricLine[] {
  const rows: { at: number; body: ReturnType<typeof readBody> }[] = [];
  let offset = 0;
  const stamp = /\[(\d+):(\d{2})(?:\.(\d{1,3}))?\]/y;
  for (const raw of plainBrackets(lrc).split(/\r?\n/)) {
    const adjustment = /^\[offset:\s*([+-]?\d+)\s*\]\s*$/i.exec(raw);
    if (adjustment) {
      const ms = Number(adjustment[1]);
      if (Number.isSafeInteger(ms)) offset = ms;
      continue;
    }
    const starts = new Set<number>();
    let pos = 0;
    for (;;) {
      stamp.lastIndex = pos;
      const match = stamp.exec(raw);
      if (!match) break;
      pos = stamp.lastIndex;
      const at = timestampMs(match[1], match[2], match[3]);
      if (Number.isFinite(at)) starts.add(at);
      if (rows.length + starts.size > maxRows) return [];
    }
    if (!starts.size) continue;
    // Read a repeated refrain just once, even when it contains many word tags.
    const body = readBody(raw.slice(pos).trim());
    for (const at of starts) rows.push({ at, body });
  }
  rows.sort((a, b) => a.at - b.at);
  // In LRC a positive file offset advances the words. Clip both lines and word marks
  // to the audio clock so an early first line does not introduce a new word delay.
  const onClock = (at: number) => Math.max(0, at - offset);
  return rows.map(({ at, body: { text, syllables, lastWordAt = 0 } }, i) => {
    const start = onClock(at);
    const plain = { time: start / 1000, text };
    // Word marks are absolute: a repeated refrain is line-only unless its own
    // occurrence actually contains these marks. Never synthesize exact word times.
    if (!syllables || syllables[0].at < at || lastWordAt > (rows[i + 1]?.at ?? Infinity))
      return plain;
    const words: TimedLyricWord[] = [];
    for (const [j, syllable] of syllables.entries()) {
      // Fully elapsed syllables must already be lit on the first frame. Keep their distinct
      // starts instead of collapsing their spans (and React keys) to zero.
      const elapsedBeforeAudio = (syllables[j + 1]?.at ?? Infinity) <= offset;
      const clock = elapsedBeforeAudio ? syllable.at - offset : onClock(syllable.at);
      const position = (clock - start) / 1000;
      const prev = words[words.length - 1];
      if (prev) prev.end = position;
      if (syllable.text) words.push({ text: syllable.text, start: position });
    }
    return words.length ? { ...plain, words } : plain;
  });
}

/** A local file is used only while this track's lyrics panel is open. */
export async function readLocalLrc(file: Pick<Blob, 'size' | 'text'>): Promise<LyricLine[] | null> {
  if (file.size > 256 * 1024) return null;
  const rows = parseLRC((await file.text()).replace(/^\uFEFF/, ''), 2000);
  if (!rows.some((row) => row.text)) return null;
  return rows;
}

export function wordFill(word: TimedLyricWord, elapsed: number, reducedMotion: boolean): number {
  if (elapsed < word.start) return 0;
  if (reducedMotion || word.end === undefined || word.end <= word.start) return 1;
  return Math.min(1, (elapsed - word.start) / (word.end - word.start));
}
