/** The spectrum laid around a closed line: bass and treble mirrored, without a seam. */

const HALF = 32;

/** 64 bins of the engine → 32 levels: neighbours merged, the quiet treble raised, noise cut. */
export function smoothBins(bins: readonly number[]): number[] {
  const step = bins.length / HALF;
  return Array.from({ length: HALF }, (_, i) => {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += bins[Math.floor(i * step + k)] ?? 0;
    const lifted = (sum / step) * (0.75 + (i / HALF) * 0.9);
    return Math.min(1, Math.max(0, lifted - 0.05) * 1.05);
  });
}

/** How far the light reaches (0-1) at `turn` of the way around; both ends of a round meet. */
export function ringReach(levels: ArrayLike<number>, turn: number): number {
  const n = levels.length;
  const round = turn - Math.floor(turn);
  // There and back again: the loudest part meets itself at the start, the quietest in the middle.
  const at = (round < 0.5 ? round : 1 - round) * 2 * (n - 1);
  let sum = 0;
  let weights = 0;
  for (let k = Math.floor(at) - 2; k <= Math.floor(at) + 3; k++) {
    const away = (k - at) / 1.15;
    const weight = Math.exp(-away * away);
    const i = k < 0 ? -k : k > n - 1 ? 2 * (n - 1) - k : k;
    sum += (levels[i] ?? 0) * weight;
    weights += weight;
  }
  return sum / weights;
}
