/**
 * What the light behind the window follows. The playing cover lights the whole app; a page with a
 * cover of its own (an album, an artist) lights it instead while it is open; My Wave gives the place
 * where the ribbon stands. The painter is components/DynamicBackground.
 */
import { type CoverLight, NIGHT } from './cover-light.ts';

export interface Point {
  x: number;
  y: number;
}

interface Scene {
  track: CoverLight;
  page: { light: CoverLight; from: Point } | null;
  /** The element the ribbon runs behind; null while no such page is open. */
  stage: HTMLElement | null;
  /** What stands over the stage with words on it: the ribbon goes out before it reaches them. */
  clear: HTMLElement | null;
  /** The music right now, 0 to 1. */
  energy: number;
  bass: number;
  spectrum: number[];
}

export const scene: Scene = {
  track: NIGHT,
  page: null,
  stage: null,
  clear: null,
  energy: 0,
  bass: 0,
  spectrum: [],
};

const listeners = new Set<() => void>();
const changed = () => {
  for (const fn of listeners) fn();
};

export function onScene(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

let trackOnly = false;

/** The page whose light the window has; none while the player covers the window. */
export const scenePage = () => (trackOnly ? null : scene.page);
export const sceneLight = (): CoverLight => scenePage()?.light ?? scene.track;

/** True while something opaque lies over the whole window: the light under it need not be painted. */
export let sceneCovered = false;
export function coverScene(): () => void {
  sceneCovered = true;
  return () => {
    sceneCovered = false;
    changed();
  };
}

/** For the full-screen player: the light is the track's, whatever page lies under it. */
export function keepTrackLight(): () => void {
  trackOnly = true;
  changed();
  return () => {
    trackOnly = false;
    changed();
  };
}

export function setTrackLight(light: CoverLight) {
  scene.track = light;
  changed();
}

let leaving: ReturnType<typeof setTimeout> | undefined;

/** The page's own light. Going from one album to the next must not flash the player's light between. */
export function setPageLight(light: CoverLight | null, from: Point = { x: 0, y: 0 }) {
  clearTimeout(leaving);
  if (light) {
    scene.page = { light, from };
    changed();
    return;
  }
  leaving = setTimeout(() => {
    scene.page = null;
    changed();
  }, 160);
}

interface Stage {
  el: HTMLElement;
  clear: HTMLElement | null;
}
const stages: Stage[] = [];
const setStage = () => {
  const top = stages[stages.length - 1];
  scene.stage = top?.el ?? null;
  scene.clear = top?.clear ?? null;
  changed();
};

/** Puts the ribbon behind `el`; the returned function gives the place back to the stage before it. */
export function takeStage(el: HTMLElement, clear: HTMLElement | null = null): () => void {
  const stage = { el, clear };
  stages.push(stage);
  setStage();
  return () => {
    stages.splice(stages.lastIndexOf(stage), 1);
    setStage();
  };
}

export function setSound(energy: number, bass: number, spectrum: number[]) {
  scene.energy = energy;
  scene.bass = bass;
  scene.spectrum = spectrum;
}

/* ── Motion of the ribbon ─────────────────────────────────────── */

export const BANDS = 16;

export interface Motion {
  phase: number;
  amp: number;
  bass: number;
  kick: number;
  /** How fast the silk flows; it comes to rest when the music stops. */
  flow: number;
  /** 0: the ribbon lies in the player, 1: it stands behind the cover. */
  open: number;
  spectrum: number[];
}

export const restingMotion = (): Motion => ({
  phase: 0,
  amp: 0.28,
  bass: 0,
  kick: 0,
  flow: 0,
  open: 0,
  spectrum: Array(BANDS).fill(0),
});

const towards = (now: number, goal: number, rate: number) => {
  const next = now + (goal - now) * Math.min(1, rate);
  return Math.abs(goal - next) < 0.002 ? goal : next;
};

/** One band of the ribbon from the analyser's bins: neighbours are averaged, so the line stays smooth. */
export function toBands(bins: readonly number[], bands = BANDS): number[] {
  return Array.from({ length: bands }, (_, i) => {
    const from = Math.floor((i / bands) ** 1.5 * bins.length * 0.8);
    const to = Math.max(from + 1, Math.floor(((i + 1) / bands) ** 1.5 * bins.length * 0.8));
    let sum = 0;
    for (let n = from; n < to; n++) sum += bins[n] ?? 0;
    return sum / (to - from);
  });
}

/** Moves the ribbon by `dt` seconds. False once nothing would change on the next frame. */
export function stepMotion(m: Motion, dt: number, playing: boolean, hasStage: boolean): boolean {
  const goal = playing ? 0.32 + scene.energy * 0.68 : 0.28;
  const bass = playing ? scene.bass : 0;
  m.amp = towards(m.amp, goal, dt * 5);
  // A sudden rise in the bass is a beat: a quick swell that decays.
  if (bass - m.bass > 0.12) m.kick = 1;
  m.kick = Math.max(0, m.kick - dt * 3);
  m.bass = towards(m.bass, bass, dt * 10);
  m.flow = towards(m.flow, playing ? 0.62 + m.amp * 0.7 + m.kick * 0.5 : 0, dt * 2.2);
  m.phase += dt * m.flow;
  m.open = towards(m.open, hasStage ? 1 : 0, dt * (hasStage ? 2.6 : 4.2));
  m.spectrum = m.spectrum.map((was, i) =>
    towards(was, playing ? (scene.spectrum[i] ?? 0) : 0, dt * 6),
  );
  return (
    playing ||
    m.flow > 0 ||
    m.kick > 0 ||
    m.amp !== goal ||
    m.open !== (hasStage ? 1 : 0) ||
    m.spectrum.some((v) => v > 0)
  );
}
