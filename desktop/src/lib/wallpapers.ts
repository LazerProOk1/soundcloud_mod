import type { SceneLook } from './scene-looks.ts';

const SCENE_PREFIX = 'scene:';
/** Pictures that shipped with the app before the living backgrounds. */
const PRESET_PREFIX = 'preset:';

export interface LivingBackground {
  /** Saved in settings: keep it stable. */
  id: string;
  look: SceneLook;
  labelKey: string;
}

export const LIVING_BACKGROUNDS: readonly LivingBackground[] = (
  ['silk', 'glass', 'aurora', 'mesh', 'eclipse', 'smoke', 'dunes', 'vinyl'] as const
).map((look) => ({ id: SCENE_PREFIX + look, look, labelKey: `settings.scene_${look}` }));

/** Settings and backups of older versions name a picture: its closest living background stands in. */
const FORMER: Record<string, SceneLook> = {
  'solar-amber.png': 'mesh',
  'indigo-prism.png': 'glass',
  'crimson-silk.png': 'silk',
  'emerald-aurora.png': 'aurora',
  vinyl: 'vinyl',
  orbit: 'eclipse',
  dunes: 'dunes',
  rain: 'smoke',
};

/** The living background behind a saved name; null for the plain light and for own pictures. */
export function livingLook(name: string): SceneLook | null {
  if (name.startsWith(PRESET_PREFIX)) return FORMER[name.slice(PRESET_PREFIX.length)] ?? null;
  return LIVING_BACKGROUNDS.find(({ id }) => id === name)?.look ?? null;
}

/** True for a picture that the listener added. */
export const isOwnPicture = (name: string) =>
  !!name && !name.startsWith(SCENE_PREFIX) && !name.startsWith(PRESET_PREFIX);

/** Where the app's own server gives out a picture of the listener. */
export function resolveWallpaperUrl(name: string, staticPort: number | null): string | null {
  if (!isOwnPicture(name) || !staticPort) return null;
  return `http://127.0.0.1:${staticPort}/wallpapers/${encodeURIComponent(name)}`;
}
