import React, { useEffect, useRef } from 'react';
import { onScene, sceneLight } from '../../lib/scene';
import { createPreviewPainter } from '../../lib/scene-gl';
import type { SceneLook } from '../../lib/scene-looks';

let painter: ReturnType<typeof createPreviewPainter> = null;
let users = 0;
/** One after another: a new look has to be compiled, several at once would hold the page up. */
const waiting = new Map<HTMLCanvasElement, () => void>();
let next = 0;
const work = () => {
  const [first] = waiting;
  next = 0;
  if (!first) return;
  waiting.delete(first[0]);
  first[1]();
  if (waiting.size) next = window.setTimeout(work, 30);
};
const ask = (canvas: HTMLCanvasElement, paint: () => void) => {
  waiting.set(canvas, paint);
  next ||= window.setTimeout(work, 30);
};

/** A small picture of a background in the colours of the music; it moves while pointed at. */
export const ScenePreview = React.memo(function ScenePreview({ look }: { look: SceneLook | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    users++;
    let time = 24;
    let raf = 0;
    let last = 0;
    let shown = false;
    const paint = () => {
      painter ??= createPreviewPainter();
      painter?.draw(canvas, look, sceneLight(), time);
    };
    const move = (now: number) => {
      raf = requestAnimationFrame(move);
      if (now - last < 30) return;
      // Quicker than behind the window: a glance has to be enough to see how it moves.
      if (last) time += Math.min(0.1, (now - last) / 1000) * 3;
      last = now;
      paint();
    };
    const start = () => {
      if (!raf && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        raf = requestAnimationFrame(move);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    const seen = new IntersectionObserver(([entry]) => {
      shown = entry.isIntersecting;
      if (shown) ask(canvas, paint);
    });
    seen.observe(canvas);
    const tile = canvas.closest('button');
    tile?.addEventListener('pointerenter', start);
    tile?.addEventListener('pointerleave', stop);
    const off = onScene(() => shown && ask(canvas, paint));
    return () => {
      stop();
      off();
      seen.disconnect();
      waiting.delete(canvas);
      tile?.removeEventListener('pointerenter', start);
      tile?.removeEventListener('pointerleave', stop);
      if (--users) return;
      painter?.free();
      painter = null;
    };
  }, [look]);
  return <canvas ref={ref} aria-hidden="true" className="scene-preview" />;
});
