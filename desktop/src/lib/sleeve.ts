import { deepHue, lchToHex } from './cover-light.ts';

/** Colours and grooves of the sleeve that is printed for a name without a picture. */
export interface Sleeve {
  light: string;
  deep: string;
  /** Where the middle of the record lies, in percent. */
  x: number;
  y: number;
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
    light: lchToHex({ l: 0.56, c: 0.17, h: hue }),
    deep: lchToHex({ l: 0.2, c: 0.09, h: deepHue(hue) }),
    x: 66 + ((seed >>> 8) % 40),
    y: -6 + ((seed >>> 16) % 40),
  };
}
