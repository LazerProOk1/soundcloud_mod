import { type RefObject, useEffect } from 'react';
import { subscribeAudioFft } from '../../../lib/audio-fft';
import { bandX, curvePath, gainY } from '../../../lib/eq-curve';
import { EQ_BAND_COUNT, EQ_FREQUENCIES } from '../../../lib/equalizer';
import { type Spring, stepSpring } from '../../../lib/lyric-motion';
import { useSettingsStore } from '../../../stores/settings';

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)');
/** Capsules of the spectrum. */
const BARS = 60;
/** The analyser spreads its bins evenly over the octaves from here to half the sample rate. */
const [LOWEST, HIGHEST] = [50, 22_050];
/** Bands wake one after another when the board opens. */
const WAKE_MS = 26;

const goals = () => {
  const { eqEnabled, eqGains } = useSettingsStore.getState();
  return Array.from({ length: EQ_BAND_COUNT }, (_, i) => (eqEnabled ? (eqGains[i] ?? 0) : 0));
};

/** The bins under every capsule, so that the sound stands over the band that changes it. */
const PLACES = Array.from({ length: BARS }, (_, k) => {
  const octave = ((k + 0.5) / BARS) * EQ_BAND_COUNT - 0.5;
  const hertz = EQ_FREQUENCIES[0] * 2 ** octave;
  return Math.log(hertz / LOWEST) / Math.log(HIGHEST / LOWEST);
});

/**
 * Moves the curve and its points on springs and draws the sound behind them. While a point is held
 * it stays under the pointer; the others follow.
 */
export function useEqualizerPaint(
  board: RefObject<HTMLDivElement | null>,
  held: RefObject<number | null>,
) {
  useEffect(() => {
    const root = board.current;
    const canvas = root?.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!root || !canvas || !ctx) return;
    const [line, fill] = root.querySelectorAll('path');
    const nodes = root.querySelectorAll<HTMLElement>('.eq-node');
    const springs: Spring[] = nodes.length
      ? Array.from({ length: EQ_BAND_COUNT }, () => ({ at: 0, speed: 0 }))
      : [];
    const levels = new Float32Array(BARS);
    const born = performance.now();
    let heard: readonly number[] = [];
    let loudest = 0.3;
    let heardAt = 0;
    let settled = false;
    let colour = '';
    let raf = 0;
    let last = 0;

    const moveCurve = (now: number, dt: number) => {
      let moving = false;
      for (const [i, goal] of goals().entries()) {
        const spring = springs[i];
        if (STILL.matches || held.current === i) {
          spring.at = goal;
          spring.speed = 0;
        } else if (now - born < i * WAKE_MS) moving = true;
        else moving = stepSpring(spring, goal, dt, 2.3, 0.58) || moving;
        nodes[i].style.transform = `translateY(${gainY(spring.at).toFixed(2)}%)`;
      }
      const path = curvePath(springs.map((spring) => spring.at));
      line.setAttribute('d', path);
      fill.setAttribute('d', `${path}L100 50L0 50Z`);
      return moving;
    };

    const drawSound = (dt: number) => {
      const { width, height } = canvas;
      const step = width / BARS;
      const wide = step * 0.46;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = colour;
      ctx.beginPath();
      let loud = 0;
      for (const [k, place] of PLACES.entries()) {
        const at = Math.max(0, place * heard.length - 0.5);
        const low = Math.min(heard.length - 1, Math.floor(at));
        const next = Math.min(heard.length - 1, low + 1);
        const raw = heard.length ? heard[low] + (heard[next] - heard[low]) * (at - low) : 0;
        // Below the lowest bin nothing is measured: the row fades out there.
        const goal = (raw / loudest) ** 1.5 * Math.min(1, Math.max(0.25, 1 + place * 8));
        levels[k] += (goal - levels[k]) * (1 - Math.exp(-dt * (goal > levels[k] ? 24 : 7)));
        loud = Math.max(loud, levels[k]);
        const tall = Math.max(wide, levels[k] * height * 0.82);
        ctx.roundRect(k * step + (step - wide) / 2, height - tall, wide, tall + wide, wide / 2);
      }
      ctx.fill();
      return loud > 0.01;
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // On a pause no more sound comes: what was heard last must not stay.
      if (now - heardAt > 200) heard = [];
      const moving = !settled && moveCurve(now, dt);
      settled = !moving;
      if (drawSound(dt) || moving) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const wake = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      colour = getComputedStyle(canvas).color;
      wake();
    };
    resize();
    const watch = new ResizeObserver(resize);
    watch.observe(canvas);
    const offStore = useSettingsStore.subscribe((s, prev) => {
      if (s.eqGains === prev.eqGains && s.eqEnabled === prev.eqEnabled) return;
      settled = false;
      wake();
    });

    let offSound: (() => void) | null = null;
    // The analyser costs the audio engine time: it runs only while the board can be seen.
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === !!offSound) return;
      offSound?.();
      offSound = entry.isIntersecting
        ? subscribeAudioFft((bins) => {
            heard = bins;
            heardAt = performance.now();
            // Quiet songs fill the board as well as loud ones.
            loudest = Math.max(0.3, loudest * 0.995, ...bins);
            if (!STILL.matches) wake();
          })
        : null;
    });
    seen.observe(root);

    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
      seen.disconnect();
      offSound?.();
      offStore();
    };
  }, [board, held]);
}

export const nodeLeft = (index: number) => `${bandX(index) - 50 / EQ_BAND_COUNT}%`;
