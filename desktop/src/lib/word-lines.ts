/** Reads the answer of the Lyrics+ server: the time of every syllable, who sings, what is behind. */
import { type LyricLine, plainBrackets, type TimedLyricWord } from './lyric-timing.ts';

interface Syllable {
  /** Milliseconds from the start of the recording. */
  time: number;
  duration: number;
  text: string;
  isBackground?: boolean;
}

export interface WordLyricsAnswer {
  lyrics?: {
    time: number;
    duration: number;
    text: string;
    syllabus?: Syllable[];
    element?: { singer?: string };
  }[];
  metadata?: {
    title?: string;
    artist?: string;
    language?: string;
    /** Who the singers are; what is not a person is everyone together. */
    agents?: Record<string, { type?: string }>;
  };
  processingTime?: {
    selectedSongMetadata?: { title?: string; artist?: string; duration?: number };
  };
}

/** A silence this long between two lines is a break; the source only leaves a hole there. */
const BREAK_MS = 4_000;
/** Puts what is sung behind the line in brackets, the way timed texts everywhere write it. */
function markBehind(syllables: Syllable[]): Syllable[] {
  return syllables.map((syllable, i) => {
    if (!syllable.isBackground) return syllable;
    let text = syllable.text.replace(/[()]/g, '');
    if (!syllables[i - 1]?.isBackground) text = text.replace(/^\s*/, (space) => `${space}(`);
    if (!syllables[i + 1]?.isBackground) text = text.replace(/\s*$/, (space) => `)${space || ' '}`);
    return { ...syllable, text };
  });
}

/** Some songs come with every apostrophe written twice, "don''t", or with wide brackets. */
const plainSigns = (text: string) => plainBrackets(text.replace(/''/g, "'"));

/** The same for a text that was stored before this was known. */
export const withPlainSigns = (lines: LyricLine[]): LyricLine[] =>
  lines.some((line) => /''|（/.test(line.text))
    ? lines.map((line) => ({
        ...line,
        text: plainSigns(line.text),
        words: line.words?.map((word) => ({ ...word, text: plainSigns(word.text) })),
      }))
    : lines;

export function readWordLyrics({ lyrics = [], metadata }: WordLyricsAnswer): LyricLine[] {
  const lines: LyricLine[] = [];
  let quietFrom = 0;
  for (const row of lyrics) {
    if (!Number.isFinite(row.time)) continue;
    const syllables = markBehind(
      (row.syllabus ?? []).filter((s) => s.text).map((s) => ({ ...s, text: plainSigns(s.text) })),
    );
    const text = (syllables.length ? syllables.map((s) => s.text).join('') : plainSigns(row.text))
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const from = Math.min(row.time, ...syllables.map((s) => s.time));
    if (lines.length && from - quietFrom >= BREAK_MS)
      lines.push({ time: quietFrom / 1000, text: '' });
    const words: TimedLyricWord[] = syllables.map((s) => ({
      text: s.text,
      start: (s.time - from) / 1000,
      end: (s.time + s.duration - from) / 1000,
    }));
    const singer = row.element?.singer ?? '';
    const alone = (metadata?.agents?.[singer]?.type ?? 'person') === 'person';
    lines.push({
      time: from / 1000,
      text,
      ...(words.length ? { words } : null),
      ...(singer && alone ? { singer } : null),
    });
    quietFrom = Math.max(quietFrom, row.time + row.duration);
  }
  return lines;
}
