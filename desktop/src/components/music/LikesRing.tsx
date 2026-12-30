import React, { useEffect, useMemo, useRef, useState } from 'react';
import { playIcon } from '../../ice/index.js';
import { art } from '../../lib/formatters';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { IceIcon } from '../ui/IceIcon';
import './likes-ring.css';

const PLACES = 18;
const STEP = 360 / PLACES;
/** Fewer different covers than this and the ring would repeat itself in view. */
const RING_MIN = 6;
/** One turn of the ring by itself; the same as in likes-ring.css. */
const TURN_MS = 170_000;
/** How far a drag of one pixel turns the ring: the cover in front stays under the pointer. */
const DEGREES_PER_PX = 0.095;
/** Where the eye, the ring and its covers are, in pixels; the same as in likes-ring.css. */
const EYE = 620;
const LEVEL = 0.73;
const TILT = (6 * Math.PI) / 180;
const FAR = 900;
const HALF = 142;

/**
 * Which place of the ring is drawn `x` and `y` pixels away from its middle. Chromium cannot tell: the
 * covers stand around the eye, and most clicks went through them.
 */
function placeAt(x: number, y: number, turned: number): number | null {
  const up = y * Math.cos(TILT) + EYE * Math.sin(TILT);
  const ahead = EYE * Math.cos(TILT) - y * Math.sin(TILT);
  const degrees = (Math.atan2(x, ahead) * 180) / Math.PI + turned;
  const place = Math.round(degrees / STEP);
  const aside = ((degrees - place * STEP) * Math.PI) / 180;
  const across = FAR * Math.tan(aside);
  const along = (up * FAR) / (Math.hypot(x, ahead) * Math.cos(aside));
  if (Math.abs(across) > HALF || Math.abs(along) > HALF) return null;
  return ((place % PLACES) + PLACES) % PLACES;
}

export function ringTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const track of tracks) {
    if (!track.artwork_url || seen.has(track.artwork_url)) continue;
    seen.add(track.artwork_url);
    out.push(track);
    if (out.length === PLACES) break;
  }
  return out.length < RING_MIN ? [] : out;
}

const RingCover = React.memo(function RingCover({
  track,
  queue,
  place,
  front,
  pointed,
}: {
  track: Track;
  queue: Track[];
  place: number;
  front: boolean;
  pointed: boolean;
}) {
  const { isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const play = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // The kit moves an icon when its button is pointed at, and here the pointer never reaches it.
    const icon = pointed && play.current?.firstElementChild;
    if (icon) playIcon(icon);
  }, [pointed]);
  return (
    <button
      type="button"
      tabIndex={-1}
      data-front={front || undefined}
      data-pointed={pointed || undefined}
      className="likes-ring-cover"
      style={{ '--place': place } as React.CSSProperties}
      onClick={togglePlay}
      onContextMenu={(e) => openTrackMenu(e, track)}
    >
      <img
        src={art(track.artwork_url, 't300x300') ?? ''}
        alt=""
        decoding="async"
        draggable={false}
      />
      <span className="likes-ring-words">
        <span className="block truncate text-[19px] font-bold tracking-[-0.03em]">{title}</span>
        <span className="block truncate text-[15px] text-white/80">{artist.primary}</span>
      </span>
      <span ref={play} className="likes-ring-play">
        <IceIcon name={isThisPlaying ? 'pause' : 'play'} size={40} solid />
      </span>
    </button>
  );
});

/**
 * The latest likes stand around the viewer and slowly pass by; a drag turns them. The cover in front
 * (or the pointed one) is reported, so the page can take its light.
 */
export const LikesRing = React.memo(function LikesRing({
  tracks,
  queue,
  onLight,
}: {
  tracks: Track[];
  queue: Track[];
  onLight: (cover: string | null) => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);
  const places = useMemo(
    () =>
      // Covers that come round again start from the middle: never next to themselves.
      Array.from({ length: PLACES }, (_, i) => {
        const round = Math.floor(i / tracks.length);
        return tracks[(i + round * Math.floor(tracks.length / 2)) % tracks.length];
      }),
    [tracks],
  );
  const lit = places[pointed ?? front]?.artwork_url ?? null;
  useEffect(() => onLight(lit), [lit, onLight]);

  useEffect(() => {
    const box = view.current;
    const wheel = hand.current;
    if (!box || !wheel) return;
    let angle = 0;
    let speed = 0;
    let frame = 0;
    let from: { x: number; at: number; id: number; moved: boolean } | null = null;
    let mouse: { x: number; y: number } | null = null;
    let seen = true;
    const turned = () => {
      const time = Number(ring.current?.getAnimations()[0]?.currentTime ?? 0);
      return angle + (time / TURN_MS) * 360;
    };
    const under = ({ x, y }: { x: number; y: number }) => {
      const { left, top, width, height } = box.getBoundingClientRect();
      return placeAt(x - left - width / 2, y - top - height * LEVEL, turned());
    };
    const point = () => setPointed(mouse && under(mouse));
    const leave = () => {
      mouse = null;
      point();
    };
    // Clicks land on the view; the cover under them gets the same one.
    const pass = (e: MouseEvent) => {
      const place = e.isTrusted ? under(e) : null;
      if (place === null) return;
      e.preventDefault();
      e.stopPropagation();
      ring.current?.children[place].dispatchEvent(new MouseEvent(e.type, e));
    };
    const turn = (by: number) => {
      angle += by;
      wheel.style.setProperty('--hand', `${angle}deg`);
    };
    const roll = () => {
      turn(speed);
      speed *= 0.95;
      frame = Math.abs(speed) > 0.01 ? requestAnimationFrame(roll) : 0;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      cancelAnimationFrame(frame);
      speed = 0;
      from = { x: e.clientX, at: e.clientX, id: e.pointerId, moved: false };
    };
    const move = (e: PointerEvent) => {
      mouse = { x: e.clientX, y: e.clientY };
      if (from?.id !== e.pointerId) {
        point();
        return;
      }
      if (!from.moved && Math.abs(e.clientX - from.at) < 6) return;
      if (!from.moved) box.setPointerCapture(e.pointerId);
      from.moved = true;
      speed = (from.x - e.clientX) * DEGREES_PER_PX;
      from.x = e.clientX;
      turn(speed);
    };
    const up = () => {
      if (from?.moved) {
        frame = requestAnimationFrame(roll);
        // The click that ends a drag must not start the cover under it.
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      }
      from = null;
    };
    const stop = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const swipe = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      turn(e.deltaX * DEGREES_PER_PX);
    };
    const look = () => {
      if (!seen || document.hidden) return;
      setFront(((Math.round(turned() / STEP) % PLACES) + PLACES) % PLACES);
      point();
    };
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
    });
    sight.observe(box);
    const timer = setInterval(look, 500);
    look();
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', leave);
    box.addEventListener('click', pass);
    box.addEventListener('contextmenu', pass);
    box.addEventListener('wheel', swipe, { passive: false });
    return () => {
      sight.disconnect();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('pointerleave', leave);
      box.removeEventListener('click', pass);
      box.removeEventListener('contextmenu', pass);
      box.removeEventListener('wheel', swipe);
    };
  }, []);

  return (
    // The same tracks head the list below, where the keyboard and a screen reader find them.
    <div
      ref={view}
      className="likes-ring-view"
      data-over={pointed !== null || undefined}
      aria-hidden="true"
    >
      <div ref={hand} className="likes-ring-hand">
        <div ref={ring} className="likes-ring">
          {places.map((track, place) => (
            <RingCover
              // biome-ignore lint/suspicious/noArrayIndexKey: a short list fills several places
              key={place}
              track={track}
              queue={queue}
              place={place}
              front={place === (pointed ?? front)}
              pointed={place === pointed}
            />
          ))}
        </div>
      </div>
    </div>
  );
});
