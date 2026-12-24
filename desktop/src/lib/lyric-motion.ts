/** How the words of a lyric line move while they are sung: what lights up when, and how far it rises. */
import type { TimedLyricWord } from './lyric-timing.ts';

/** The smallest piece that fills with light on its own; times are seconds from the line's start. */
export interface LyricCell {
  text: string;
  start: number;
  end?: number;
}

export interface LyricWord {
  cells: LyricCell[];
  start: number;
  end: number;
  /** Drawn out: it moves letter by letter. */
  held: boolean;
  /** A space stands after it. */
  space: boolean;
}

/** From this length on, a word is held rather than spoken. */
const HELD_SECS = 0.95;
/** Scripts whose letters stand apart. Others join them, and cut into letters they would fall apart. */
const APART = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{M}\p{N}\p{P}\s]+$/u;
const JOINED =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** A line written right to left keeps its text in one piece, or its foreign words would swap places. */
export const flowsBackwards = (text: string) => JOINED.test(text);

const lettersOf = ({ text, start, end = start }: LyricCell): LyricCell[] => {
  const letters = [...text.normalize('NFC')];
  const step = (end - start) / letters.length;
  return letters.map((letter, i) => ({
    text: letter,
    start: start + step * i,
    end: start + step * (i + 1),
  }));
};

function toWord(cells: LyricCell[], space: boolean): LyricWord {
  const text = cells.map((c) => c.text).join('');
  const { start } = cells[0];
  const last = cells[cells.length - 1];
  const end = last.end ?? last.start + 0.4;
  const letters = [...text].length;
  const held =
    last.end !== undefined &&
    end - start >= HELD_SECS &&
    letters > 1 &&
    letters < 15 &&
    APART.test(text);
  return { cells: held ? cells.flatMap(lettersOf) : cells, start, end, held, space };
}

/** Words of a line whose source gives the time of every syllable. */
export function sungWords(syllables: TimedLyricWord[]): LyricWord[] {
  const words: LyricWord[] = [];
  let cells: LyricCell[] = [];
  const close = (space: boolean) => {
    if (cells.length) words.push(toWord(cells, space));
    else if (space && words.length) words[words.length - 1].space = true;
    cells = [];
  };
  for (const { text, start, end } of syllables) {
    if (/^\s/.test(text)) close(true);
    // One mark may stand over several words: they share its time by their length.
    const parts = text.trim().split(/\s+/).filter(Boolean);
    const total = parts.join('').length;
    let done = 0;
    for (const [i, part] of parts.entries()) {
      if (i > 0) close(true);
      const at = (n: number) => (end === undefined ? start : start + ((end - start) * n) / total);
      const from = at(done);
      done += part.length;
      cells.push({ text: part, start: from, end: end === undefined ? undefined : at(done) });
    }
    if (parts.length && /\s$/.test(text)) close(true);
  }
  close(false);
  return words;
}

/** Vowels tell how long a word is sung better than its length does. */
export const weight = (word: string) =>
  (word.match(/[аеёиоуыэюяіїє]|[aeiouy]+/giu)?.length ?? 1) + word.length * 0.12;

/* ── Movement ─────────────────────────────────────────────────── */

export interface Pose {
  scale: number;
  /** Up, in parts of the letter's height. */
  lift: number;
  glow: number;
}

export const WAITING: Pose = { scale: 0.965, lift: 0, glow: 0 };
export const SUNG: Pose = { scale: 1, lift: 0.035, glow: 0 };
export const RESTING: Pose = { scale: 1, lift: 0, glow: 0 };

/** Where a word wants to be at `elapsed` seconds of its line. */
export function wordPose({ start, end }: LyricWord, elapsed: number): Pose {
  if (elapsed < start) return WAITING;
  if (elapsed >= end) return SUNG;
  const swell = Math.sin(Math.PI * ((elapsed - start) / (end - start)) ** 0.8);
  // A quick word only nods; a longer one has the time to swell.
  const force = Math.min(1, 0.45 + (end - start) * 0.7);
  return { scale: 1 + 0.05 * force * swell, lift: 0.035 + 0.035 * swell, glow: force * swell };
}

/** The same for letter `i` of a held word: a wave that runs through it with the voice. */
export function letterPose(word: LyricWord, i: number, elapsed: number): Pose {
  const { start, end, cells } = word;
  if (elapsed < start) return WAITING;
  if (elapsed >= end) return SUNG;
  const away = ((elapsed - start) / (end - start)) * cells.length - (i + 0.5);
  const near = Math.exp(-(away * away) / 2.6);
  const force = Math.min(1, 0.55 + (end - start - HELD_SECS) * 0.4);
  return {
    scale: 1 + 0.12 * force * near - (away < -1.5 ? 0.02 : 0),
    lift: 0.035 * Math.min(1, Math.max(0, away + 1)) + 0.09 * force * near,
    glow: force * near,
  };
}

/** A line lit as a whole only glows a little while it is sung. */
export function linePose(start: number, end: number, elapsed: number): Pose {
  if (elapsed <= start || elapsed >= end) return RESTING;
  return { scale: 1, lift: 0, glow: 0.5 * Math.sin((Math.PI * (elapsed - start)) / (end - start)) };
}

/** One value on a spring. */
export interface Spring {
  at: number;
  speed: number;
}

/** Moves the spring by `dt` seconds towards `goal`; false once it has come to rest there. */
export function stepSpring(s: Spring, goal: number, dt: number, hertz: number, damping: number) {
  const w = 2 * Math.PI * hertz;
  // Short steps: a late frame must not throw the spring off.
  for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
    const step = Math.min(left, 1 / 120);
    s.speed += (w * w * (goal - s.at) - 2 * damping * w * s.speed) * step;
    s.at += s.speed * step;
  }
  if (Math.abs(goal - s.at) > 0.0008 || Math.abs(s.speed) > 0.004) return true;
  s.at = goal;
  s.speed = 0;
  return false;
}

/* ── The wave of lines ────────────────────────────────────────── */

/** One push that brings a line to its new place from `by` pixels away. */
export interface Wave {
  by: number;
  /** When it sets out, in milliseconds from now. */
  start: number;
}

export const WAVE_MS = 680;
/** Places worked out for a moving line: one for every frame of a common screen. */
const PLACE_MS = 16;

/** The part of its way a wave has still to go: `cubic-bezier(0.2, 1.18, 0.35, 1)`, a soft spring. */
function wayLeft(passed: number): number {
  if (passed <= 0) return 1;
  if (passed >= 1) return 0;
  const curve = (s: number, a: number, b: number) =>
    3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
  let [low, high] = [0, 1];
  while (high - low > 1e-4) {
    const mid = (low + high) / 2;
    if (curve(mid, 0.2, 0.35) < passed) low = mid;
    else high = mid;
  }
  return 1 - curve(low, 1.18, 1);
}

/** The places of a line from now until all its waves have died down, evenly spread in time. */
export function rideWaves(waves: Wave[]): { duration: number; places: number[] } {
  const duration = Math.max(...waves.map((wave) => wave.start)) + WAVE_MS;
  const steps = Math.ceil(duration / PLACE_MS);
  const at = (time: number) =>
    waves.reduce((y, { by, start }) => y + by * wayLeft((time - start) / WAVE_MS), 0);
  const places = Array.from({ length: steps + 1 }, (_, i) => at((duration * i) / steps));
  return { duration, places };
}
