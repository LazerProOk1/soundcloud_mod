/**
 * The sound around the cover: three veils of coloured light that swell out of its edge with the
 * music and sink back. They stay inside the free space around the cover, so nothing crosses the controls.
 */
import React, { useEffect, useRef } from 'react';
import { subscribeAudioFft } from '../../../lib/audio-fft';
import { hexToRgbTriplet } from '../../../lib/color';
import { scene } from '../../../lib/scene';
import { ringReach, smoothBins } from '../../../lib/sound-ring';

/** Under the cover stands its title. */
const ROOM_BELOW = 26;
const POINTS = 180;
const CORNER = 18;

/** One ring: which part of the sound it follows and how it is painted. */
const RINGS = [
  { tone: 'side', reach: 1, lag: 2.6, from: 0.25, turn: 0.035, fill: 0.3, line: 0.5 },
  { tone: 'light', reach: 0.85, lag: 4.5, from: 0.75, turn: -0.05, fill: 0.34, line: 0.6 },
  { tone: 'glow', reach: 0.6, lag: 9, from: 0.5, turn: 0.075, fill: 0.3, line: 0.9 },
] as const;

interface Edge {
  x: number;
  y: number;
  /** The way out of the cover here. */
  nx: number;
  ny: number;
}

/** Points along a square with round corners, starting under its middle. */
function outline(size: number): Edge[] {
  const straight = size - CORNER * 2;
  const arc = (Math.PI / 2) * CORNER;
  const total = 4 * (straight + arc);
  return Array.from({ length: POINTS }, (_, i) => {
    let at = ((i / POINTS) * total + straight / 2) % total;
    let side = 0;
    while (at > straight + arc) {
      at -= straight + arc;
      side++;
    }
    // Drawn for the bottom edge, from left to right; the other sides are it, turned.
    let [x, y, nx, ny] = [at - straight / 2, size / 2, 0, 1];
    if (at > straight) {
      const a = Math.PI / 2 - (at - straight) / CORNER;
      [nx, ny] = [Math.cos(a), Math.sin(a)];
      [x, y] = [straight / 2 + nx * CORNER, straight / 2 + ny * CORNER];
    }
    const angle = (-side * Math.PI) / 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return { x: x * c - y * s, y: x * s + y * c, nx: nx * c - ny * s, ny: nx * s + ny * c };
  });
}

/** `room`: how far the light may go from the cover, in CSS pixels. */
export const Visualizer = React.memo(function Visualizer({ room }: { room: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let size = 0;
    let edge: Edge[] = [];
    let heard: number[] = [];
    let raf = 0;
    let last = 0;
    let quietSince = 0;
    let turn = 0;
    let loudest = 0.3;
    let above = room - 8;
    const levels = RINGS.map(() => new Float32Array(32));

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.clientWidth;
      size = box - room * 2;
      // In a low window the cover comes close to the tabs above it.
      const header = canvas.closest('.curtain')?.querySelector('header');
      const free = header
        ? canvas.getBoundingClientRect().top + room - header.getBoundingClientRect().bottom
        : room;
      above = Math.max(10, Math.min(room - 8, free));
      canvas.width = Math.round(box * scale);
      canvas.height = Math.round(box * scale);
      ctx.setTransform(scale, 0, 0, scale, (box / 2) * scale, (box / 2) * scale);
      edge = size > 0 ? outline(size) : [];
    };

    const paint = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      turn += dt;
      const half = size / 2 + room;
      ctx.clearRect(-half, -half, half * 2, half * 2);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1.5;
      let loud = 0;
      for (const [r, ring] of RINGS.entries()) {
        const level = levels[r];
        for (let i = 0; i < level.length; i++) {
          const goal = ((heard[i] ?? 0) / loudest) ** 1.25;
          level[i] += (goal - level[i]) * (1 - Math.exp(-dt * (goal > level[i] ? 22 : ring.lag)));
          loud = Math.max(loud, level[i]);
        }
        const [red, green, blue] = hexToRgbTriplet(scene.track[ring.tone]) ?? [255, 255, 255];
        const points = edge.map(({ x, y, nx, ny }, i) => {
          const out = ringReach(level, i / POINTS + ring.from + turn * ring.turn) * ring.reach;
          // A small cover would be lost in light that is made for a large one.
          const side = Math.min(room - 8, size * 0.3);
          const way = side + ((ny > 0 ? ROOM_BELOW : above) - side) * Math.abs(ny);
          return [x + nx * (out * way - 2), y + ny * (out * way - 2)] as const;
        });
        ctx.beginPath();
        for (let i = 0; i <= POINTS; i++) {
          const [x, y] = points[i % POINTS];
          const [toX, toY] = points[(i + 1) % POINTS];
          if (i === 0) ctx.moveTo((x + toX) / 2, (y + toY) / 2);
          else ctx.quadraticCurveTo(x, y, (x + toX) / 2, (y + toY) / 2);
        }
        ctx.closePath();
        const colour = `rgb(${red} ${green} ${blue} / `;
        ctx.fillStyle = `${colour}${ring.fill})`;
        ctx.fill();
        ctx.strokeStyle = `${colour}${ring.line * Math.min(1, loud * 3)})`;
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      // Silence: the rings are back under the cover and there is nothing more to paint.
      if (loud < 0.004) {
        raf = 0;
        last = 0;
        return;
      }
      raf = requestAnimationFrame(paint);
    };

    resize();
    const watch = new ResizeObserver(resize);
    watch.observe(canvas);
    const unsubscribe = subscribeAudioFft((bins) => {
      heard = smoothBins(bins);
      // Quiet songs fill the room as well as loud ones.
      loudest = Math.max(0.3, loudest * 0.995, ...heard);
      quietSince = performance.now();
      if (!raf && !still.matches && !document.hidden) raf = requestAnimationFrame(paint);
    });
    // On a pause no more sound comes: what was heard last must not stay on the screen.
    const hush = setInterval(() => {
      if (heard.length && performance.now() - quietSince > 180) heard = [];
    }, 200);
    return () => {
      unsubscribe();
      clearInterval(hush);
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, [room]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute"
      style={{
        inset: -room,
        width: `calc(100% + ${room * 2}px)`,
        height: `calc(100% + ${room * 2}px)`,
      }}
    />
  );
});
