/**
 * The light behind the whole window: near-black, lit in the colours of the playing cover or of the
 * page that is open, night blue while nothing plays. A new light spreads from the cover it comes from.
 * On My Wave the ribbon stands in it, and sinks into the player when the page is left.
 *
 * Only the player and what floats over it blur what is behind them, so the moving light stays cheap.
 * It is painted while something moves and rests otherwise.
 */
import React, { useEffect, useRef, useState } from 'react';
import { hexToRgba } from '../../lib/color';
import { type CoverLight, coverVars } from '../../lib/cover-light';
import { art } from '../../lib/formatters';
import {
  onScene,
  type Point,
  restingMotion,
  scene,
  sceneCovered,
  sceneLight,
  scenePage,
  stepMotion,
} from '../../lib/scene';
import { createScenePainter, type ScenePainter } from '../../lib/scene-gl';
import { isOwnPicture, livingLook } from '../../lib/wallpapers';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { useTrackLight } from './useTrackLight';

/** Seconds a new light needs to reach the far corner. */
const WIPE = 1.25;
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Runs the painter on a canvas; returns the stop. */
function runScene(
  canvas: HTMLCanvasElement,
  painter: ScenePainter,
  look: {
    light: boolean;
    /** Most device pixels painted for one of the page. */
    sharp: number;
    /** A living background can be blurred, the light has nothing to blur. */
    soft: boolean;
  },
): () => void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = restingMotion();
  const mouse = { x: 0, y: 0, on: 0, goal: 0 };
  let shown = sceneLight();
  let next = shown;
  let from: Point = { x: 0, y: 0 };
  let wipe = 0;
  let spot = { x: 0, y: 0, power: 0 };
  let time = Math.random() * 40;
  let raf = 0;
  let last = 0;
  let slow = 0;
  let ratio = Math.min(window.devicePixelRatio || 1, look.sharp);
  let width = 1;
  let height = 1;

  const stageBox = () => {
    const box = scene.stage?.getBoundingClientRect();
    return box?.width ? box : null;
  };

  /** Where a new light starts: the page's cover, the wave's cover, or the player's. */
  const origin = (): Point => {
    const page = scenePage();
    if (page) return page.from;
    const box = stageBox();
    if (box) return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    return { x: 48, y: height - 48 };
  };

  const schedule = () => {
    if (!raf && !document.hidden && !sceneCovered) raf = requestAnimationFrame(paint);
  };

  const paint = (now: number) => {
    raf = 0;
    const gap = now - last;
    const stage = stageBox();
    const playing = usePlayerStore.getState().isPlaying && !still;
    // Away from My Wave only the slow light moves: half the frames are enough.
    if (last && gap < 30 && !stage && !wipe && motion.open === 0) {
      schedule();
      return;
    }
    const dt = last ? Math.min(0.05, gap / 1000) : 0.016;
    // A weak machine gets a smaller picture before it gets a slower one.
    slow = gap > 42 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 24 && ratio > 0.7) {
      ratio = Math.max(0.7, ratio * 0.72);
      slow = 0;
      painter.resize(width, height, ratio);
    }
    last = now;

    const light = sceneLight();
    if (light !== next && !wipe) {
      next = light;
      from = origin();
      wipe = still ? 1 : 0.0001;
    }
    if (wipe) {
      // Skipping through tracks: hurry to the light that is waiting.
      wipe += (dt / WIPE) * (light === next ? 1 : 3);
      if (wipe >= 1) {
        shown = next;
        wipe = 0;
      }
    }

    const moving = stepMotion(motion, dt, playing, !!stage);
    if (still) Object.assign(motion, { open: stage ? 1 : 0, amp: 0.4, phase: 6 });
    time += dt * (playing ? 1 : motion.flow);
    mouse.on += (mouse.goal - mouse.on) * Math.min(1, dt * 5);

    const reach = Math.hypot(width, height) + 400;
    const open = ease(motion.open);
    const rest = { x: width / 2, y: height - 46 };
    const cover = stage
      ? { x: stage.left + stage.width / 2, y: stage.top + stage.height / 2 }
      : rest;
    const page = scenePage();
    const goal = stage
      ? { x: cover.x, y: Math.max(cover.y, height * -0.2), power: 1 }
      : page
        ? { x: page.from.x, y: page.from.y, power: 0.74 }
        : { x: width * 0.3, y: -height * 0.06, power: 0.62 };
    const pull = spot.power ? Math.min(1, dt * 3.4) : 1;
    spot = {
      x: mix(spot.x, goal.x, pull),
      y: mix(spot.y, goal.y, pull),
      power: mix(spot.power, goal.power, pull),
    };
    // Scrolled away with its page, the ribbon goes out before the shelves reach it.
    const inView = stage ? Math.min(1, Math.max(0, (stage.bottom + 60) / (height * 0.42))) : 1;

    const words = scene.clear?.getBoundingClientRect();
    painter.draw({
      from: shown,
      to: wipe ? next : shown,
      wipe: [from.x, from.y, wipe ? ease(Math.min(1, wipe)) * reach : 0],
      spot: [spot.x, spot.y, spot.power, stage ? 9 : 6.5],
      light: look.light,
      blur: look.soft ? useSettingsStore.getState().backgroundBlur : 0,
      at: [mix(rest.x, cover.x, open), mix(rest.y, cover.y, open), Math.min(height, 860) * 0.98],
      alpha: open * inView,
      clear: words ? [words.left, words.bottom] : [-200, -200],
      open: 0.12 + 0.88 * open,
      phase: motion.phase + 2,
      amp: motion.amp,
      kick: motion.kick,
      bands: motion.spectrum,
      mouse: [mouse.x, mouse.y, mouse.on],
      time,
    });

    const target = scene.stage;
    if (target) {
      target.style.setProperty('--bass', (motion.bass * 0.6 + motion.kick * 0.5).toFixed(3));
      target.style.setProperty(
        '--sway',
        (Math.sin(motion.phase * 0.6) * (2 + motion.amp * 6)).toFixed(2),
      );
    }
    const settling =
      Math.abs(goal.x - spot.x) + Math.abs(goal.y - spot.y) > 0.6 ||
      Math.abs(goal.power - spot.power) > 0.004 ||
      Math.abs(mouse.goal - mouse.on) > 0.01;
    if (wipe || light !== next || (!still && (moving || settling))) schedule();
    else last = 0;
  };

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    painter.resize(width, height, ratio);
    schedule();
  };
  const move = (event: PointerEvent) => {
    if (!scene.stage || still) return;
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.goal = 1;
    schedule();
  };
  const leave = () => {
    mouse.goal = 0;
  };
  resize();
  const offs = [
    onScene(schedule),
    usePlayerStore.subscribe((s, prev) => {
      if (s.isPlaying !== prev.isPlaying) schedule();
    }),
    useSettingsStore.subscribe((s, prev) => {
      if (s.backgroundBlur !== prev.backgroundBlur) schedule();
    }),
  ];
  window.addEventListener('resize', resize);
  // The ribbon stands behind a cover that scrolls with its page.
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerleave', leave);
  document.addEventListener('visibilitychange', schedule);
  canvas.addEventListener('webglcontextrestored', schedule);
  return () => {
    for (const off of offs) off();
    window.removeEventListener('resize', resize);
    window.removeEventListener('scroll', schedule, { capture: true });
    window.removeEventListener('pointermove', move);
    document.removeEventListener('pointerleave', leave);
    document.removeEventListener('visibilitychange', schedule);
    canvas.removeEventListener('webglcontextrestored', schedule);
    if (raf) cancelAnimationFrame(raf);
  };
}

export const DynamicBackground = React.memo(function DynamicBackground() {
  const artwork = usePlayerStore((s) => art(s.currentTrack?.artwork_url, 't300x300'));
  const picture = useSettingsStore((s) => isOwnPicture(s.backgroundImage));
  const look = useSettingsStore((s) => livingLook(s.backgroundImage));
  const flat = useSettingsStore((s) => s.panelStyle === 'flat');
  const strength = useSettingsStore(
    (s) => (s.lightStrength / 100) * (livingLook(s.backgroundImage) ? 1 - s.livingDim / 100 : 1),
  );
  const light = useTrackLight(artwork);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(true);
  const [layers, setLayers] = useState<CoverLight[]>([light]);

  useEffect(() => {
    const apply = () => {
      const now = sceneLight();
      const root = document.documentElement.style;
      for (const [name, value] of Object.entries(coverVars(now))) root.setProperty(name, value);
      root.setProperty('--art-tint', hexToRgba(now.light, 0.26));
      root.setProperty('--art-glow', hexToRgba(now.light, 0.4));
      setLayers((prev) => (prev[prev.length - 1] === now ? prev : [...prev.slice(-1), now]));
    };
    apply();
    return onScene(apply);
  }, []);

  // Solid panels are plain by themselves; a background chosen by hand stands behind them all the same.
  const lit = !picture && (!!look || !flat);
  // Without one the ribbon of My Wave would show only in the gap at the edge of the window.
  const bare = flat && !look;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const painter = createScenePainter(canvas, look);
    if (!painter) {
      setPainted(false);
      return;
    }
    document.documentElement.classList.toggle('scene-lit', lit);
    const stop = runScene(canvas, painter, {
      light: lit,
      sharp: look ? 1.35 : 1.75,
      soft: !!look,
    });
    return () => {
      stop();
      document.documentElement.classList.remove('scene-lit');
    };
  }, [lit, look, bare]);

  if (bare) return null;
  if (painted)
    return (
      <canvas ref={canvasRef} aria-hidden="true" className="scene" style={{ opacity: strength }} />
    );
  if (!lit) return null;
  // No WebGL on this machine: the same light, standing still.
  return (
    <div aria-hidden="true" className="window-light" style={{ opacity: strength }}>
      {layers.map((layer, i) => (
        <div
          key={JSON.stringify(layer)}
          className={i > 0 ? 'window-light-in' : undefined}
          style={coverVars(layer)}
          onAnimationEnd={() => setLayers((prev) => prev.slice(-1))}
        />
      ))}
    </div>
  );
});
