import { useEffect, useRef } from 'react';
import { createRecordPainter } from '../lib/record-gl';
import { recordLabel } from '../lib/record-label';

/** Radians a second: a slow drift while nobody is in a hurry, 33⅓ turns a minute while signing in. */
const DRIFT = 0.16;
const PLAYING = (33.333 / 60) * Math.PI * 2;
const FRAME_MS = 1000 / 31;
/** Where the words end, in pixels from the left. */
const WORDS = 430;

/** The record behind the words of the login page. It starts to play when the sign-in does. */
export function LoginScene({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const goal = useRef(DRIFT);
  goal.current = playing ? PLAYING : DRIFT;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let painter: ReturnType<typeof createRecordPainter> = null;
    let raf = 0;
    let last = 0;
    let gone = false;
    let turn = 0.35;
    let speed = DRIFT;
    let power = still ? 1 : 0;
    const lamp = { x: 0, y: 0, toX: 0, toY: 0 };

    const paint = (now: number) => {
      if (!still) raf = requestAnimationFrame(paint);
      if (!still && now - last < FRAME_MS) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // A motor needs a moment to bring the record up to its speed.
      speed += (goal.current - speed) * Math.min(1, dt * 1.6);
      turn = (turn - speed * dt) % (Math.PI * 2);
      power += (1 - power) * Math.min(1, dt * 1.9);
      lamp.x += (lamp.toX - lamp.x) * Math.min(1, dt * 2.6);
      lamp.y += (lamp.toY - lamp.y) * Math.min(1, dt * 2.6);
      const wide = canvas.width / Math.max(1, canvas.height);
      // A narrow window: the record makes room for the words as long as its label is in sight.
      const across = Math.min(
        wide * 0.43,
        Math.max(wide * 0.33, WORDS / window.innerHeight - wide / 2 + 0.68),
      );
      painter?.draw({
        place: [across, -0.03, 0.72],
        tilt: [-0.62, -0.36],
        lamp: [lamp.x, lamp.y],
        turn,
        power,
        time: now / 1000,
      });
    };
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * ratio);
      canvas.height = Math.round(window.innerHeight * ratio);
      if (still) paint(0);
    };
    const move = (event: PointerEvent) => {
      lamp.toX = (event.clientX / window.innerWidth) * 1.4 - 0.7;
      lamp.toY = 0.5 - event.clientY / window.innerHeight;
    };
    // The label is printed in the font of the app, which may still be on its way.
    const family = getComputedStyle(document.body).fontFamily;
    void document.fonts
      .load(`800 40px ${family}`)
      .catch(() => undefined)
      .then(() => {
        if (gone) return;
        painter = createRecordPainter(canvas, recordLabel(1024, { font: family }));
        if (!painter) return;
        resize();
        if (!still) raf = requestAnimationFrame(paint);
      });
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', move);
      painter?.free();
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="login-scene" />;
}
