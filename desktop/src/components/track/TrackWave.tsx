import { useQuery } from '@tanstack/react-query';
import { fetch } from '@tauri-apps/plugin-http';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, subscribe } from '../../lib/audio';
import type { CoverLight } from '../../lib/cover-light';
import { art, durLong } from '../../lib/formatters';
import type { Comment } from '../../lib/hooks';
import { spreadPins, waveformBars, waveformUrl } from '../../lib/waveform';
import type { Track } from '../../stores/player';
import { LetterAvatar } from '../ui/LetterAvatar';

/** One bar with the gap after it, in pixels. */
const STEP = 5;
const BAR = 3;
/** The part of the height over the water line; what lies under it is the reflection. */
const ABOVE = 0.72;
const PIN = 24;
/** A comment is shown for this long when the music reaches it. */
const SAID_MS = 4500;

/** No levels yet, or none at all: a quiet line that still shows where the song is. */
const FLAT = Array(200).fill(1);

function useLevels(track: Track) {
  const url = waveformUrl(track.waveform_url);
  return useQuery({
    queryKey: ['waveform', url],
    enabled: !!url,
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
    queryFn: async () => {
      const answer = await fetch(url as string);
      if (!answer.ok) throw new Error(`waveform ${answer.status}`);
      const { samples } = (await answer.json()) as { samples?: number[] };
      return samples ?? [];
    },
  });
}

/**
 * The recording itself, from edge to edge: what has played is lit by the cover, the rest waits. A
 * click plays from that place, and the comments stand at the moments they are about.
 */
export const TrackWave = React.memo(function TrackWave({
  track,
  current,
  light,
  comments,
  onSeek,
}: {
  track: Track;
  /** The player holds this track, playing or not. */
  current: boolean;
  light: CoverLight;
  comments: Comment[];
  onSeek: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const { data: levels } = useLevels(track);
  const length = track.duration / 1000;
  const [width, setWidth] = useState(0);
  /** The pointer, 0 to 1; null while it is away. */
  const hover = useRef<number | null>(null);
  const paintRef = useRef<() => void>(() => {});

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen || width <= 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const height = el.clientHeight;
    el.width = width * ratio;
    el.height = height * ratio;
    const count = Math.floor((width + STEP - BAR) / STEP);
    const known = !!levels?.length;
    const bars = known ? waveformBars(levels, count) : FLAT.slice(0, count).map(() => 0);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const born = performance.now();
    const line = Math.round(height * ABOVE);
    let raf = 0;

    const draw = (from: number, to: number, fill: string | CanvasGradient, grown: number) => {
      if (to <= from) return;
      pen.save();
      pen.beginPath();
      pen.rect(from, 0, to - from, height);
      pen.clip();
      pen.fillStyle = fill;
      for (const [part, alpha] of [
        [1, 1],
        [(height - line) / line, 0.34],
      ]) {
        pen.globalAlpha = alpha;
        pen.beginPath();
        for (let i = Math.max(0, Math.floor(from / STEP)); i < count && i * STEP < to; i++) {
          // The bars rise one after another, from the start of the song to its end.
          const rise = Math.min(1, Math.max(0, grown * 1.8 - (i / count) * 0.8));
          const tall = Math.max(2, bars[i] * line * part * (1 - (1 - rise) ** 3));
          if (part === 1) pen.roundRect(i * STEP, line - tall, BAR, tall, 1.5);
          else pen.roundRect(i * STEP, line + 3, BAR, Math.min(tall, height - line - 3), 1.5);
        }
        pen.fill();
      }
      pen.restore();
    };

    const paint = () => {
      raf = 0;
      const grown = still || !known ? 1 : Math.min(1, (performance.now() - born) / 900);
      const at = current && length > 0 ? Math.min(1, getCurrentTime() / length) : 0;
      const x = at * width;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      pen.clearRect(0, 0, width, height);
      draw(x, width, 'rgba(255,255,255,0.3)', grown);
      if (x > 0) {
        // Brightest where the music is now, like a coal that burns along the recording.
        const burn = pen.createLinearGradient(Math.min(0, x - width * 0.6), 0, x, 0);
        burn.addColorStop(0, light.light);
        burn.addColorStop(0.55, light.glow);
        burn.addColorStop(1, '#ffffff');
        draw(0, x, burn, grown);
      }
      if (hover.current !== null) {
        const to = hover.current * width;
        if (to > x) draw(x, to, 'rgba(255,255,255,0.4)', grown);
        else draw(to, x, 'rgba(0,0,0,0.42)', grown);
      }
      if (clock.current) clock.current.textContent = durLong(at * track.duration);
      if (grown < 1) raf = requestAnimationFrame(paint);
    };
    paintRef.current = paint;
    paint();
    const off = subscribe(() => {
      if (!raf) paint();
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [levels, width, light, length, track.duration, current]);

  const place = (event: React.PointerEvent | React.MouseEvent) => {
    const edge = canvas.current?.getBoundingClientRect();
    return edge ? Math.min(1, Math.max(0, (event.clientX - edge.left) / edge.width)) : 0;
  };
  const point = (event: React.PointerEvent) => {
    hover.current = place(event);
    if (tip.current) {
      tip.current.textContent = durLong(hover.current * track.duration);
      tip.current.style.transform = `translateX(${hover.current * width}px) translateX(-50%)`;
    }
    paintRef.current();
  };
  const leave = () => {
    hover.current = null;
    paintRef.current();
  };
  /* Comments at their moments. */
  const timed = useMemo(
    () =>
      comments
        .filter((c) => c.timestamp != null && c.timestamp <= track.duration && c.body.trim())
        .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0)),
    [comments, track.duration],
  );
  const pins = useMemo(() => {
    if (width <= 0) return [];
    const at = timed.map((c) => (c.timestamp ?? 0) / track.duration);
    return spreadPins(at, (PIN + 4) / width).map((i) => timed[i]);
  }, [timed, width, track.duration]);
  const [pointed, setPointed] = useState<Comment | null>(null);
  const [heard, setHeard] = useState<Comment | null>(null);
  useEffect(() => {
    if (!current) {
      setHeard(null);
      return;
    }
    return subscribe(() => {
      const now = getCurrentTime() * 1000;
      let last: Comment | undefined;
      for (const c of timed) if ((c.timestamp ?? 0) <= now) last = c;
      setHeard(last && now - (last.timestamp ?? 0) < SAID_MS ? last : null);
    });
  }, [current, timed]);
  const said = pointed ?? heard;
  const saidAt = said ? (said.timestamp ?? 0) / track.duration : 0;

  return (
    <div className="track-wave">
      <button
        type="button"
        className="track-wave-body"
        onPointerMove={point}
        onPointerLeave={leave}
        onClick={(event) => onSeek(place(event) * length)}
        aria-label={t('track.playFromHere')}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <span ref={tip} className="track-wave-tip ui-float" aria-hidden="true" />
      </button>
      <div className="track-pins">
        {pins.map((comment) => (
          <button
            key={comment.id}
            type="button"
            className="track-pin"
            data-said={said?.id === comment.id || undefined}
            style={{ left: `${((comment.timestamp ?? 0) / track.duration) * 100}%` }}
            aria-label={`${comment.user.username}, ${durLong(comment.timestamp ?? 0)}`}
            onPointerEnter={() => setPointed(comment)}
            onPointerLeave={() => setPointed(null)}
            onClick={() => onSeek((comment.timestamp ?? 0) / 1000)}
          >
            <LetterAvatar
              name={comment.user.username}
              src={art(comment.user.avatar_url, 'small')}
              className="h-full w-full"
            />
          </button>
        ))}
      </div>
      <div className="track-wave-foot">
        <span ref={clock}>0:00</span>
        {said && (
          <p
            key={said.id}
            className="track-said"
            data-end={saidAt > 0.5 || undefined}
            style={{ '--at': `${saidAt * 100}%` } as React.CSSProperties}
          >
            <b>{said.user.username}</b> {said.body}
          </p>
        )}
        <span>{durLong(track.duration)}</span>
      </div>
    </div>
  );
});
