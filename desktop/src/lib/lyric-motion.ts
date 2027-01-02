/** How the words of a lyric line move while they are sung: what lights up when, and how far it rises. */
import type { TimedLyricWord } from './lyric-timing.ts';

export const LYRIC_MOTIONS = ['normal', 'soft', 'quiet', 'big'] as const;
export type LyricMotion = (typeof LYRIC_MOTIONS)[number];

/** How the listener wants the words to move. */
export interface MotionTaste {
  motion: LyricMotion;
  /** How far they move: 1 as it was made, 0 not at all. */
  force: number;
  /** The share of a word's time by which its light is ahead of the voice. */
  ahead: number;
}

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
  /** Drawn out: it lights up in one piece and glows. */
  held: boolean;
  /** A space stands after it. */
  space: boolean;
}

/** From this length on, a word is held rather than spoken. */
const HELD_SECS = 0.95;
const JOINED =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** A line written right to left keeps its text in one piece, or its foreign words would swap places. */
export const flowsBackwards = (text: string) => JOINED.test(text);

function toWord(cells: LyricCell[], space: boolean): LyricWord {
  const { start } = cells[0];
  const last = cells[cells.length - 1];
  const end = last.end ?? last.start + 0.4;
  const held = last.end !== undefined && end - start >= HELD_SECS;
  // Light that crept through a long word piece by piece looked like a stretched one.
  const whole = { text: cells.map((c) => c.text).join(''), start, end };
  return { cells: held ? [whole] : cells, start, end, held, space };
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

export const RESTING: Pose = { scale: 1, lift: 0, glow: 0 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));

/** The light sets out this much before the voice. */
const BLINK_SECS = 0.05;
/** A quicker light is a flicker. */
const LIGHT_SECS = 0.2;

/** How much of a piece of `word` is lit at `elapsed` seconds of its line. */
export function inkOf(
  cell: Pick<LyricCell, 'start' | 'end'>,
  word: Pick<LyricWord, 'start' | 'end'>,
  elapsed: number,
  ahead: number,
): number {
  const at = (time: number) => word.start + (time - word.start) * (1 - ahead) - BLINK_SECS;
  const start = at(cell.start);
  const secs = Math.max(LIGHT_SECS, at(cell.end ?? word.end) - start);
  return 1 - (1 - clamp01((elapsed - start) / secs)) ** 1.5;
}

/** Where a word wants to be at `elapsed` seconds of its line. */
export function wordPose(word: LyricWord, elapsed: number, taste: MotionTaste): Pose {
  const { start, end, held } = word;
  const { motion, force, ahead } = taste;
  const halo = held
    ? smooth((elapsed - start) / 0.7) * (1 - smooth((elapsed - end + 0.1) / 0.8))
    : 0;
  const glow = 0.55 * Math.min(1.5, force) * halo;
  if (motion !== 'normal') {
    const lit = smooth(inkOf(word, word, elapsed, ahead));
    // Large words come up to their place, the others rise from it.
    const lift = motion === 'big' ? 0.08 * (lit - 1) : 0.03 * lit;
    return { scale: 1 + 0.032 * glow, lift: lift * force, glow };
  }
  if (elapsed < start) return { scale: 1 - 0.015 * force, lift: 0, glow: 0 };
  const swell = Math.sin(Math.PI * clamp01((elapsed - start) / (end - start)) ** 0.8);
  // A quick word only nods; a longer one has the time to swell.
  const weight = Math.min(1, 0.45 + (end - start) * 0.7);
  return {
    scale: 1 + 0.022 * force * weight * swell,
    lift: force * (0.03 + 0.015 * swell),
    glow: Math.max(glow, 0.3 * Math.min(1.5, force) * weight * swell),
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

/** The way the lines go to their new places. */
export interface Glide {
  ms: number;
  /** `cubic-bezier()` of the way. */
  curve: [x1: number, y1: number, x2: number, y2: number];
  /** So much later sets out every line farther down, in milliseconds. */
  trail: number;
}

export const GLIDES: Record<LyricMotion, Glide> = {
  normal: { ms: 720, curve: [0.25, 0.9, 0.3, 1], trail: 28 },
  soft: { ms: 800, curve: [0.4, 0, 0.15, 1], trail: 20 },
  quiet: { ms: 1000, curve: [0.45, 0, 0.2, 1], trail: 0 },
  big: { ms: 750, curve: [0.4, 0, 0.1, 1], trail: 0 },
};

/** Places worked out for a moving line: one for every frame of a common screen. */
const PLACE_MS = 16;

/** The part of its way a wave has still to go. */
function wayLeft(passed: number, [x1, y1, x2, y2]: Glide['curve']): number {
  if (passed <= 0) return 1;
  if (passed >= 1) return 0;
  const curve = (s: number, a: number, b: number) =>
    3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
  let [low, high] = [0, 1];
  while (high - low > 1e-4) {
    const mid = (low + high) / 2;
    if (curve(mid, x1, x2) < passed) low = mid;
    else high = mid;
  }
  return 1 - curve(low, y1, y2);
}

/** The places of a line from now until all its waves have died down, evenly spread in time. */
export function rideWaves(
  waves: Wave[],
  { ms, curve }: Glide,
): { duration: number; places: number[] } {
  const duration = Math.max(...waves.map((wave) => wave.start)) + ms;
  const steps = Math.ceil(duration / PLACE_MS);
  const at = (time: number) =>
    waves.reduce((y, { by, start }) => y + by * wayLeft((time - start) / ms, curve), 0);
  const places = Array.from({ length: steps + 1 }, (_, i) => at((duration * i) / steps));
  return { duration, places };
}
