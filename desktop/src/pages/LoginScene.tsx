import { useEffect, useRef } from 'react';
import type { CoverLight } from '../lib/cover-light';
import { createPreviewPainter } from '../lib/scene-gl';

/** Nothing plays yet: the record turns in the colours of the app itself. */
const LIGHT: CoverLight = {
  ink: '#120808',
  deep: '#7c260c',
  light: '#ff6a24',
  glow: '#ff9a5c',
  side: '#b3224f',
};
const SIZE = { width: 1280, height: 800, ratio: 1 };

/** The record behind the words of the login page. */
export function LoginScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const painter = canvas && createPreviewPainter(SIZE);
    if (!canvas || !painter) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = 0;
    const paint = (now: number) => {
      if (!still) raf = requestAnimationFrame(paint);
      if (last && now - last < 30) return;
      last = now;
      painter.draw(canvas, 'vinyl', LIGHT, 8 + now / 1000);
    };
    raf = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(raf);
      painter.free();
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="login-scene" />;
}
