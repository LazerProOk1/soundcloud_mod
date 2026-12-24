/** The shape of a recording as SoundCloud measured it: 1800 levels from its start to its end. */

/**
 * Heights of `count` bars, 0 to 1. Music is mastered so loud that three quarters of its levels lie
 * within a tenth of the scale and draw a comb, so a bar's height is mostly its place among the
 * others: a chorus stands over its verse, silence stays on the ground.
 */
export function waveformBars(levels: readonly number[], count: number): number[] {
  if (levels.length === 0 || count <= 0) return [];
  const loud = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i / count) * levels.length);
    const part = levels.slice(from, Math.max(from + 1, ((i + 1) / count) * levels.length));
    return part.reduce((sum, level) => sum + level, 0) / part.length;
  });
  const sorted = [...loud].sort((a, b) => a - b);
  const top = sorted[count - 1];
  if (top <= 0) return loud.map(() => 0);
  const place = new Map(sorted.map((level, i) => [level, (i + 1) / count]));
  return loud.map((level) => (level / top) ** 3 * (0.3 + 0.7 * (place.get(level) ?? 1) ** 1.5));
}

/** The address of the levels: SoundCloud names their picture, the numbers lie beside it. */
export function waveformUrl(picture: string | undefined): string | null {
  if (!picture?.startsWith('http')) return null;
  return picture.replace(/^http:/, 'https:').replace(/\.png(?=$|\?)/i, '.json');
}

/** Which of `at` (sorted places, 0 to 1) can stand side by side when each needs `room`. */
export function spreadPins(at: readonly number[], room: number): number[] {
  const kept: number[] = [];
  let last = Number.NEGATIVE_INFINITY;
  at.forEach((place, i) => {
    if (place - last < room) return;
    kept.push(i);
    last = place;
  });
  return kept;
}
