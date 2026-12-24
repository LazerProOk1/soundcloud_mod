import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  onPoint,
}: {
  track: Track;
  queue: Track[];
  place: number;
  front: boolean;
  onPoint: (place: number | null) => void;
}) {
  const { isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  return (
    <button
      type="button"
      tabIndex={-1}
      data-front={front || undefined}
      className="likes-ring-cover group"
      style={{ '--place': place } as React.CSSProperties}
      onClick={togglePlay}
      onPointerEnter={() => onPoint(place)}
      onPointerLeave={() => onPoint(null)}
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
      <span className="likes-ring-play">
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
    let seen = true;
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
      if (from?.id !== e.pointerId) return;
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
      const time = Number(ring.current?.getAnimations()[0]?.currentTime ?? 0);
      const turned = angle + (time / TURN_MS) * 360;
      setFront(((Math.round(turned / STEP) % PLACES) + PLACES) % PLACES);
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
    box.addEventListener('wheel', swipe, { passive: false });
    return () => {
      sight.disconnect();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('wheel', swipe);
    };
  }, []);

  return (
    // The same tracks head the list below, where the keyboard and a screen reader find them.
    <div ref={view} className="likes-ring-view" aria-hidden="true">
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
              onPoint={setPointed}
            />
          ))}
        </div>
      </div>
    </div>
  );
});
