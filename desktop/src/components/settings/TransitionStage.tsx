import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useArtworkColor } from '../../hooks/useArtworkColor';
import { fadeInGain, PREVIEW_LEAD_SECS, previewTransition } from '../../lib/audio';
import { type CoverLight, coverLight } from '../../lib/cover-light';
import { art } from '../../lib/formatters';
import { Music, Play } from '../../lib/icons';
import { stepSpring } from '../../lib/lyric-motion';
import { getArtistDisplay, getDisplayTitle } from '../../lib/track-display';
import { type Track, usePlayerStore } from '../../stores/player';
import type { CrossfadeCurve } from '../../stores/settings';
import { Button } from '../ui/Button';

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)');
/** Seconds of music on the picture besides the overlap itself. */
const AROUND = PREVIEW_LEAD_SECS * 2;
const CURVES: CrossfadeCurve[] = ['equal', 'linear', 'scurve'];
/** Every track is painted as sheets of light, the brightest one the lowest. */
const SHEETS = [
  { tall: 1, alpha: 0.26, lag: 0 },
  { tall: 0.74, alpha: 0.4, lag: 0.7 },
  { tall: 0.42, alpha: 0.85, lag: 1.5 },
];

/** Loudness at a second of a song, 0 to 1: swells and beats, and the same picture every time. */
const loud = (second: number, seed: number) =>
  0.52 +
  0.2 * Math.sin(second * 1.5 + seed) +
  0.16 * Math.sin(second * 3.7 + seed * 2.1) +
  0.1 * Math.sin(second * 8.3 + seed * 3.3);

/** Paints both songs and moves them; everything it follows is read from `now`. */
function paintStage(root: HTMLElement, canvas: HTMLCanvasElement, now: () => Now) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { wake: () => {}, stop: () => {} };
  const secs = { at: now().secs, speed: 0 };
  const shapes = CURVES.map((curve) => ({ at: curve === now().curve ? 1 : 0, speed: 0 }));
  let raf = 0;
  let last = 0;
  let drift = 0;

  const gain = (at: number) =>
    CURVES.reduce((sum, curve, i) => sum + shapes[i].at * fadeInGain(at, curve), 0);

  const song = (colour: string, seed: number, total: number, share: (x: number) => number) => {
    const { width, height } = canvas;
    ctx.fillStyle = colour;
    for (const { tall, alpha, lag } of SHEETS) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      const step = width / 150;
      const reach = (x: number) =>
        Math.max(0.006, loud((x / width) * total + drift + lag, seed) * share(x / width) * tall) *
        height *
        0.49;
      for (let x = 0; x <= width + 1; x += step) ctx.lineTo(x, height / 2 - reach(x));
      for (let x = width; x >= -1; x -= step) ctx.lineTo(x, height / 2 + reach(x));
      ctx.fill();
    }
  };

  const frame = (time: number) => {
    raf = 0;
    // Another page of the settings is open: nothing to paint until the canvas has a size again.
    if (!canvas.width || !canvas.height) {
      last = 0;
      return;
    }
    const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
    last = time;
    const { secs: goal, curve, lights, playing, started } = now();
    let moving = stepSpring(secs, goal, dt, 1.7, 0.72);
    for (const [i, name] of CURVES.entries())
      moving = stepSpring(shapes[i], name === curve ? 1 : 0, dt, 1.7, 0.9) || moving;
    if (STILL.matches) {
      secs.at = goal;
      for (const [i, name] of CURVES.entries()) shapes[i].at = name === curve ? 1 : 0;
    }
    if (playing && !STILL.matches) drift += dt * 0.55;

    const together = Math.max(0.02, secs.at);
    const total = together + AROUND;
    const from = AROUND / 2 / total;
    const across = (x: number) => (x - from) / (together / total);
    const { width, height } = canvas;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    // Where both sound their light adds up.
    ctx.globalCompositeOperation = 'lighter';
    song(lights[0].glow, 1, total, (x) => gain(1 - across(x)));
    song(lights[1].glow, 4, total, (x) => gain(across(x)));
    ctx.globalCompositeOperation = 'source-over';

    const passed = started ? (time - started) / 1000 / total : 2;
    const running = passed <= 1;
    if (running) {
      // What was heard stays bright, the rest waits.
      const x = passed * width;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x, 0, width - x, height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      const wide = Math.max(2, height / 70);
      ctx.beginPath();
      ctx.roundRect(x - wide / 2, 0, wide, height, wide / 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    root.style.setProperty('--from', `${(from * 100).toFixed(2)}%`);
    root.style.setProperty('--leaving', String(running ? gain(1 - across(passed)) : 1));
    root.style.setProperty('--coming', String(running ? gain(across(passed)) : 1));
    if (moving || running || (playing && !STILL.matches)) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const watch = new ResizeObserver(() => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    wake();
  });
  watch.observe(canvas);
  return {
    wake,
    stop: () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    },
  };
}

interface Now {
  secs: number;
  curve: CrossfadeCurve;
  lights: [CoverLight, CoverLight];
  playing: boolean;
  /** When the listener pressed "listen"; 0 when nothing is being tried. */
  started: number;
}

function Song({ track, label, end }: { track: Track | undefined; label: string; end?: boolean }) {
  const cover = art(track?.artwork_url, 't200x200');
  return (
    <div className={`mix-song ${end ? 'is-coming' : ''}`}>
      <span className="mix-cover">
        {cover ? <img src={cover} alt="" /> : <Music size={26} className="text-white/45" />}
      </span>
      <span className="block truncate text-[14px] font-semibold text-white">
        {track ? getDisplayTitle(track) : label}
      </span>
      <span className="block truncate text-[13px] text-white/65">
        {track ? getArtistDisplay(track).primary : ''}
      </span>
    </div>
  );
}

/** The end of one song and the beginning of the next, each in the light of its own cover. */
export const TransitionStage = React.memo(function TransitionStage({
  secs,
  curve,
}: {
  secs: number;
  curve: CrossfadeCurve;
}) {
  const { t } = useTranslation();
  const playingNow = usePlayerStore((s) => s.currentTrack) ?? undefined;
  const queued = usePlayerStore((s) => s.queue[s.queueIndex + 1]);
  // While a transition is heard the picture keeps its two songs, though the player has moved on.
  const [trial, setTrial] = useState<{ at: number; pair: [Track?, Track?] } | null>(null);
  const [current, next] = trial?.pair ?? [playingNow, queued];
  const playing = usePlayerStore((s) => s.isPlaying);
  const leaving = useArtworkColor(art(current?.artwork_url, 't200x200'));
  const coming = useArtworkColor(art(next?.artwork_url, 't200x200'));
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof paintStage>>(null);

  const state = useRef<Now>(null!);
  state.current = {
    secs,
    curve,
    lights: [coverLight(leaving), coverLight(coming)],
    playing,
    started: trial?.at ?? 0,
  };
  useEffect(() => {
    if (!root.current || !canvas.current) return;
    painter.current = paintStage(root.current, canvas.current, () => state.current);
    return painter.current.stop;
  }, []);
  useEffect(() => {
    if (!trial) return;
    const timer = setTimeout(setTrial, (secs + AROUND) * 1000, null);
    return () => clearTimeout(timer);
  }, [trial, secs]);
  // Every render may have changed what is drawn.
  useEffect(() => painter.current?.wake());

  return (
    <div ref={root} className="mix">
      <div className="mix-scene">
        <Song track={current} label={t('transitions.current')} />
        <div className="mix-sound" aria-hidden="true">
          <canvas ref={canvas} />
          <span className="mix-both" data-off={secs === 0 || undefined}>
            {secs > 0 && t('transitions.together', { count: secs })}
          </span>
        </div>
        <Song track={next} label={t('transitions.next')} end />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button
          kind="main"
          className="px-5"
          icon={<Play size={15} fill="currentColor" />}
          onClick={() => {
            const pair: [Track?, Track?] = [playingNow, queued];
            if (previewTransition()) setTrial({ at: performance.now(), pair });
          }}
          disabled={!playingNow || !queued || secs === 0}
        >
          {t('transitions.listen')}
        </Button>
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-white/65">
          {t(current && next ? 'transitions.listenDesc' : 'transitions.listenEmpty')}
        </p>
      </div>
    </div>
  );
});
