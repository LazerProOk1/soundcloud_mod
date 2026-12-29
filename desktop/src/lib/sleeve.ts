import { deepHue, lchToHex } from './cover-light.ts';

/** Light of the sleeve that stands for a name without a picture. */
export interface Sleeve {
  /** From the upper left corner. */
  light: string;
  /** From the opposite one. */
  side: string;
  deep: string;
}

/** Apart from each other, so that neighbours in a list differ; yellow turns to mud in the dark. */
const HUES = [8, 32, 48, 142, 166, 194, 222, 252, 278, 304, 336];

/** One name always gets one sleeve. */
export function sleeveOf(name: string): Sleeve {
  let seed = 2166136261;
  for (const letter of name.trim().toLowerCase()) {
    seed = Math.imul(seed ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0;
  }
  const hue = HUES[seed % HUES.length];
  return {
    light: lchToHex({ l: 0.52, c: 0.13, h: hue }),
    side: lchToHex({ l: 0.38, c: 0.12, h: (hue + 40) % 360 }),
    deep: lchToHex({ l: 0.19, c: 0.05, h: deepHue(hue) }),
  };
}
