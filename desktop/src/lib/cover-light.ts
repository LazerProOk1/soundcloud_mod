/** The light a cover throws on the window: a near-black ink, a deep shade, the light and its glow. */
import type { ArtworkColors } from '../hooks/useArtworkColor';
import { type Rgb, rgbToHex } from './color.ts';

export interface CoverLight {
  /** The dark everything lies on. */
  ink: string;
  /** Where the light dies out. */
  deep: string;
  light: string;
  /** The brightest point: thin lines and halos. */
  glow: string;
  /** A second light of another hue: one colour alone turns to mud when it fades into the dark. */
  side: string;
}

type Lch = { l: number; c: number; h: number };

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB → OKLCH: equal lightness looks equal, and a hue stays itself when it gets darker. */
export function rgbToLch(rgb: Rgb): Lch {
  const [r, g, b] = rgb.map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

/** The nearest colour the screen can show: chroma gives way, lightness and hue stay. */
export function lchToHex({ l, c, h }: Lch): string {
  const rad = (h * Math.PI) / 180;
  for (let chroma = c; ; chroma *= 0.96) {
    const a = chroma * Math.cos(rad);
    const b = chroma * Math.sin(rad);
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
    ];
    if (chroma < 0.002 || rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
      const [r, g, bl] = rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255));
      return rgbToHex([r, g, bl]);
    }
  }
}

/** Orange and yellow turn to mud in the dark: they lean to red, yellow-green leans to green. */
export function deepHue(h: number): number {
  if (h >= 30 && h <= 100) return 14 + ((h - 30) / 70) * 14;
  if (h > 100 && h < 135) return 135 + (h - 100) * 0.4;
  return h;
}

const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Night blue: the light of the window while nothing plays. */
export const NIGHT: CoverLight = {
  ink: '#08080b',
  deep: '#121a4a',
  light: '#3551c9',
  glow: '#a9bbff',
  side: '#7a37c4',
};

/** The most colourful part of a cover is its light, the darkest coloured one its shade. */
export function coverLight(colors: ArtworkColors | null | undefined): CoverLight {
  if (!colors) return NIGHT;
  const all = [colors.dominant, colors.secondary, colors.tertiary].map(rgbToLch);
  const vivid = all.filter((c) => c.c > 0.035);
  // A black-and-white cover gives white light, not a random hue.
  if (!vivid.length) {
    return {
      ink: lchToHex({ l: 0.125, c: 0.003, h: 270 }),
      deep: lchToHex({ l: 0.24, c: 0.008, h: 270 }),
      light: lchToHex({ l: 0.52, c: 0.012, h: 265 }),
      glow: lchToHex({ l: 0.92, c: 0.008, h: 260 }),
      side: lchToHex({ l: 0.42, c: 0.02, h: 250 }),
    };
  }
  const main = vivid.reduce((a, b) => (b.c > a.c ? b : a));
  const shade = vivid.reduce((a, b) => (b.l < a.l ? b : a));
  const tone = (l: number, c: number, h: number, from: Lch) =>
    lchToHex({ l, c: Math.min(c, Math.max(c * 0.72, from.c * 1.2)), h });
  const hue = deepHue(main.h);
  // Another hue of the cover itself, if it has one; a neighbour on the wheel otherwise.
  const other = vivid.find((c) => hueGap(deepHue(c.h), hue) > 34);
  return {
    ink: lchToHex({ l: 0.125, c: 0.006, h: deepHue(shade.h) }),
    deep: tone(0.3, 0.15, deepHue(shade.h), shade),
    // Bright enough to keep its own hue: only on the way down does orange have to lean to red.
    light: tone(0.62, 0.22, main.h + (((hue - main.h + 540) % 360) - 180) * 0.45, main),
    glow: tone(0.84, 0.12, main.h, main),
    side: tone(0.5, 0.21, other ? deepHue(other.h) : (hue + 318) % 360, other ?? main),
  };
}

/** The light as CSS variables, for the whole window or for one page. */
export function coverVars(light: CoverLight): Record<string, string> {
  return Object.fromEntries(Object.entries(light).map(([name, hex]) => [`--cover-${name}`, hex]));
}
