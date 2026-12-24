import { EQ_BAND_COUNT, EQ_MAX_GAIN, EQ_MIN_GAIN } from './equalizer.ts';

/** Room kept free above +12 and below -12 dB, in percent of the board. */
const ROOM = 9;

/** Where a band stands on the board, in percent from its left edge. */
export const bandX = (index: number) => ((index + 0.5) / EQ_BAND_COUNT) * 100;

/** Where a gain stands on the board, in percent from its top. */
export const gainY = (gain: number) =>
  ROOM + ((EQ_MAX_GAIN - gain) / (EQ_MAX_GAIN - EQ_MIN_GAIN)) * (100 - 2 * ROOM);

/** The gain under a point of the board, in steps of half a decibel. */
export function gainAt(y: number): number {
  const share = (y - ROOM) / (100 - 2 * ROOM);
  const gain = EQ_MAX_GAIN - Math.min(1, Math.max(0, share)) * (EQ_MAX_GAIN - EQ_MIN_GAIN);
  return Math.round(gain * 2) / 2;
}

/** The band whose column is under a point of the board. */
export const bandAt = (x: number) =>
  Math.min(EQ_BAND_COUNT - 1, Math.max(0, Math.floor((x / 100) * EQ_BAND_COUNT)));

/**
 * A smooth line through all gains from edge to edge of a 100 x 100 board. It never rises above its
 * points (monotone cubic), so a flat part next to a boost stays flat.
 */
export function curvePath(gains: readonly number[]): string {
  const at = [
    [0, gainY(gains[0])],
    ...gains.map((gain, i) => [bandX(i), gainY(gain)]),
    [100, gainY(gains[gains.length - 1])],
  ];
  const slope = (i: number) => (at[i + 1][1] - at[i][1]) / (at[i + 1][0] - at[i][0]);
  const tilt = at.map((_, i) => {
    if (i === 0 || i === at.length - 1) return 0;
    const [before, after] = [slope(i - 1), slope(i)];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  const n = (value: number) => Number(value.toFixed(2));
  let path = `M0 ${n(at[0][1])}`;
  for (let i = 0; i < at.length - 1; i++) {
    const [[x0, y0], [x1, y1]] = [at[i], at[i + 1]];
    const third = (x1 - x0) / 3;
    path += `C${n(x0 + third)} ${n(y0 + tilt[i] * third)} ${n(x1 - third)} ${n(y1 - tilt[i + 1] * third)} ${n(x1)} ${n(y1)}`;
  }
  return path;
}
