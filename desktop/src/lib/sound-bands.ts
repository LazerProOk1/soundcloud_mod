export interface Levels {
  /** 0 to 1 for every band. */
  now: number[];
  /** The loudest each band has been lately. */
  peaks: number[];
}

/** A capsule is never lower than it is wide. */
export const LEAST = 0.2;

export const quietLevels = (bands: number): Levels => ({
  now: Array(bands).fill(LEAST),
  peaks: Array(bands).fill(0.05),
});

/**
 * The next levels from the bins of the analyser. Every band is measured against its own peak:
 * the treble is always quieter than the bass and would hardly move otherwise.
 */
export function stepLevels({ peaks }: Levels, bins: readonly number[]): Levels {
  const size = Math.max(1, Math.floor((bins.length * 0.8) / peaks.length));
  const heard = peaks.map((_, i) => {
    let sum = 0;
    for (let n = i * size; n < (i + 1) * size; n++) sum += bins[n] ?? 0;
    return sum / size;
  });
  const top = peaks.map((peak, i) => Math.max(0.05, peak * 0.992, heard[i]));
  return {
    peaks: top,
    now: heard.map((v, i) => LEAST + (1 - LEAST) * (v / top[i]) ** 2.2),
  };
}
