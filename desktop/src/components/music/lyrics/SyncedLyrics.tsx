/**
 * Lyrics that follow the song: the sung line stands sharp in the middle. With the time of every word
 * the words light up as they are sung, in the way the listener has chosen; without it the line fills
 * with light from top to bottom.
 */
import { invoke } from '@tauri-apps/api/core';
import React, { useEffect, useMemo, useRef } from 'react';
import { getCurrentTime, seek, subscribe } from '../../../lib/audio';
import {
  arrivals,
  LEAD_SECS,
  type LyricItem,
  type LyricPart,
  layOutLyrics,
} from '../../../lib/lyric-lines';
import {
  GLIDES,
  type Glide,
  inkOf,
  type LyricCell,
  type LyricWord,
  linePose,
  type MotionTaste,
  type Pose,
  RESTING,
  rideWaves,
  type Spring,
  stepSpring,
  type Wave,
  wordPose,
} from '../../../lib/lyric-motion';
import { wordFill } from '../../../lib/lyric-timing';
import type { LyricLine } from '../../../lib/lyrics';
import { usePlayerStore } from '../../../stores/player';
import { type LyricsSize, useSettingsStore } from '../../../stores/settings';
import './lyrics.css';

/** The dots leave this long before the voice comes in. */
const GAP_LEAVE_SECS = 0.55;
/** Auto-follow resumes this long after the user scrolled the lyrics by hand. */
const MANUAL_SCROLL_MS = 3500;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
/** The song was wound to another place, not played on. */
const WOUND_SECS = 2;
/** Light runs over so many lines above and below the middle while the text stands still. */
const LIT_ABOVE = 5;
const LIT_BELOW = 9;
/** Lines within this distance of the sung one take part in the wave; farther ones jump. */
const WAVE_SPAN = 8;
/**
 * WebKit draws a line that starts or stops moving over into another layer and leaves the tails of its
 * letters behind there. Lines that can be seen keep a layer of their own; others change theirs out of
 * sight. Chromium has no such trouble and would draw a scaled layer less sharply.
 */
const LAYERS = !/Chrom/.test(navigator.userAgent);
const LAYER_SPAN = 10;
/** A large line without word times comes out of the blur within this time, not as it is sung. */
const COME_SECS = 0.7;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Where the lines around `idx` stand in the view right now. */
function placesAround(container: HTMLElement, lines: HTMLElement[], idx: number) {
  const places = new Map<number, number>();
  const last = Math.min(lines.length - 1, idx + WAVE_SPAN);
  for (let i = Math.max(0, idx - WAVE_SPAN); i <= last; i++)
    places.set(i, lines[i].offsetTop - container.scrollTop);
  return places;
}

/** The waves every line still rides on, and the animation that carries it. */
const rides = new WeakMap<HTMLElement, { waves: Wave[]; by: Animation }>();

/**
 * Lets the lines go from where they stood to where they stand now, with a delay that grows with the
 * distance from line `idx`. The page is already in its new place: the scroll and the row of a break
 * that opened or closed are both made up for by moving the lines.
 *
 * Uses Web Animations rather than toggling CSS transitions: switching transitions off for a frame
 * also snapped the line's own highlight (scale, colour, blur) that had just changed. A wave that
 * comes while an earlier one still runs goes on top of it, so quick lines stay smooth. The sum is
 * worked out here: WebKit moves additive animations on the page's own thread, and on battery that
 * is half as often.
 */
function wave(
  container: HTMLElement,
  lines: HTMLElement[],
  idx: number,
  before: Map<number, number>,
  glide: Glide,
) {
  for (const [i, place] of placesAround(container, lines, idx)) {
    const by = (before.get(i) ?? place) - place;
    if (Math.abs(by) < 1) continue;
    const ride = rides.get(lines[i]);
    const passed = Number(ride?.by.currentTime ?? 0);
    const waves = (ride?.waves ?? [])
      .map((one) => ({ ...one, start: one.start - passed }))
      .filter((one) => one.start + glide.ms > 0);
    // Lines above the sung one lead, the ones below trail a little more.
    waves.push({ by, start: (i < idx ? 0 : i - idx + 1) * glide.trail });
    const { duration, places } = rideWaves(waves, glide);
    const next = lines[i].animate(
      places.map((y) => ({ translate: `0 ${y.toFixed(2)}px` })),
      { duration },
    );
    // What already moves goes on without waiting for the next frame.
    if (waves.length > 1) next.startTime = document.timeline.currentTime;
    ride?.by.cancel();
    rides.set(lines[i], { waves, by: next });
  }
}

/* ── One line in motion ───────────────────────────────────────── */

interface Body {
  el: HTMLElement;
  pose: (elapsed: number) => Pose;
  scale: Spring;
  lift: Spring;
  glow: Spring;
}

/** One line on the page: fills it with light and moves its words. */
class SungLine {
  private readonly bodies: Body[] = [];
  private readonly cells: { el: HTMLElement; cell: LyricCell; word?: LyricWord; ink: number }[] =
    [];
  /** False once the line was left: its words sink back and it can be forgotten. */
  live = true;

  constructor(
    line: HTMLElement,
    item: LyricItem,
    private readonly taste: MotionTaste,
  ) {
    const { motion } = taste;
    const partEls = line.querySelectorAll<HTMLElement>('.lyric-part');
    for (const [p, part] of [item.lead, ...item.behind].entries()) {
      const partEl = partEls[p];
      if (!partEl) return;
      if (motion === 'quiet') {
        this.cells.push({ el: partEl, cell: part, ink: -1 });
        continue;
      }
      if (!part.words.length) {
        const end = motion === 'big' ? Math.min(part.end, part.start + COME_SECS) : part.end;
        this.cells.push({ el: partEl, cell: { ...part, end }, ink: -1 });
        this.add(partEl, (elapsed) => linePose(part.start, part.end, elapsed));
        continue;
      }
      const wordEls = partEl.querySelectorAll<HTMLElement>('.lyric-w');
      const cellEls = partEl.querySelectorAll<HTMLElement>('.lyric-segment');
      let n = 0;
      for (const [w, word] of part.words.entries()) {
        this.add(wordEls[w], (elapsed) => wordPose(word, elapsed, taste));
        for (const cell of word.cells) {
          const el = cellEls[n++];
          if (!el) return;
          this.cells.push({ el, cell, word, ink: -1 });
        }
      }
    }
  }

  private add(el: HTMLElement | undefined, pose: Body['pose']) {
    if (!el) return;
    const spring = () => ({ at: 0, speed: 0 });
    this.bodies.push({ el, pose, scale: { at: 1, speed: 0 }, lift: spring(), glow: spring() });
  }

  light(elapsed: number, still: boolean) {
    for (const part of this.cells) {
      const { cell, word } = part;
      const fill =
        word && !still
          ? inkOf(cell, word, elapsed, this.taste.ahead)
          : wordFill(cell, elapsed, still);
      const ink = Math.round(fill * 1000) / 1000;
      if (ink === part.ink) continue;
      part.ink = ink;
      part.el.style.setProperty('--lit', String(ink));
      part.el.toggleAttribute('data-sung', ink > 0);
    }
  }

  /** `dt` null puts every word where it belongs at once. Returns whether something still moves. */
  move(elapsed: number, dt: number | null): boolean {
    let moving = false;
    // The one of old swings a little; the others follow their light without a swing.
    const [hertz, damping] = this.taste.motion === 'normal' ? [1.7, 0.85] : [4, 1];
    for (const body of this.bodies) {
      const goal = this.live ? body.pose(elapsed) : RESTING;
      const { scale, lift, glow } = body;
      const was = [scale.at, lift.at, glow.at];
      if (dt === null) {
        for (const [s, at] of [
          [scale, goal.scale],
          [lift, goal.lift],
          [glow, goal.glow],
        ] as const) {
          s.at = at;
          s.speed = 0;
        }
      } else {
        moving = stepSpring(scale, goal.scale, dt, hertz, damping) || moving;
        moving = stepSpring(lift, goal.lift, dt, hertz, damping) || moving;
        moving = stepSpring(glow, goal.glow, dt, hertz, damping) || moving;
      }
      if (was[0] === scale.at && was[1] === lift.at && was[2] === glow.at) continue;
      const { style } = body.el;
      style.transform =
        scale.at === 1 && lift.at === 0
          ? ''
          : `translateY(${(-lift.at).toFixed(4)}em) scale(${scale.at.toFixed(4)})`;
      if (glow.at > 0.01) style.setProperty('--shine', glow.at.toFixed(3));
      else style.removeProperty('--shine');
    }
    return moving;
  }

  clear() {
    for (const { el } of this.bodies) {
      el.style.transform = '';
      el.style.removeProperty('--shine');
    }
  }
}

/* ── The page ─────────────────────────────────────────────────── */

const Part = ({ part }: { part: LyricPart }) =>
  part.words.length ? (
    <span className="lyric-part">
      {part.words.map((word, w) => (
        <React.Fragment key={w}>
          <span className={word.held ? 'lyric-w lyric-held' : 'lyric-w'}>
            {word.cells.map((cell, i) => (
              <span key={i} className="lyric-segment">
                {cell.text}
              </span>
            ))}
          </span>
          {word.space ? ' ' : ''}
        </React.Fragment>
      ))}
    </span>
  ) : (
    <span className="lyric-part lyric-segment lyric-whole">{part.text}</span>
  );

/** Where to scroll for the line to stand a little above the middle, or to fill a view as low as itself. */
const heightOf = (container: HTMLElement, line: HTMLElement) =>
  line.offsetTop +
  line.clientHeight / 2 -
  container.clientHeight * (line.clientHeight < container.clientHeight ? 0.44 : 0.5);

const LYRIC_SCALE: Record<LyricsSize, number> = { s: 0.8, m: 1, l: 1.22 };

export const SyncedLyrics = React.memo(function SyncedLyrics({
  lines,
  byWord,
  small = false,
  still = false,
  onPick,
  next,
}: {
  lines: LyricLine[];
  byWord: boolean;
  /** The mini player: one large line has no room there. */
  small?: boolean;
  /** Where the lines belong is not known yet: light runs over all of them. */
  still?: boolean;
  /** Given while the listener shows which line is being sung; a click then does not seek. */
  onPick?: (time: number) => void;
  /** When the line they wait for comes. */
  next?: number;
}) {
  const items = useMemo(() => layOutLyrics(lines, byWord), [lines, byWord]);
  const chosen = useSettingsStore((state) => state.lyricsMotion);
  const force = useSettingsStore((state) => state.lyricsForce);
  const ahead = useSettingsStore((state) => state.lyricsAhead);
  const motion = small && chosen === 'big' ? 'soft' : chosen;
  const duet = items.some((item) => item.side === 'right');
  const picking = !!onPick;
  const pickingRef = useRef(picking);
  pickingRef.current = picking;
  const stillRef = useRef(still);
  stillRef.current = still;
  const containerRef = useRef<HTMLDivElement>(null);
  const manualScrollRef = useRef(false);
  const syncRef = useRef<((jump?: boolean) => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const lineEls = Array.from(container.querySelectorAll<HTMLElement>('.lyric-line'));
    const taste = { motion, force: force / 50, ahead: ahead / 100 };
    const glide = GLIDES[motion];
    const comes = arrivals(items);
    let active = -1;
    let sung: SungLine | null = null;
    /** Lines just left, their words still sinking back. */
    let leaving: SungLine[] = [];
    let raf = 0;
    let last = 0;
    /** Where the song was when the text last stood still; null while it moves. */
    let seen: number | null = null;
    let manualTimer: ReturnType<typeof setTimeout> | undefined;
    manualScrollRef.current = false;

    const markManual = () => {
      // The one line of the mini player: there is nothing to scroll, and it must not stay behind.
      if (getComputedStyle(container).overflowY === 'hidden') return;
      manualScrollRef.current = true;
      // The one large line makes room for all of them, without leaving its place.
      const before =
        motion === 'big' && !container.classList.contains('is-browsed') && lineEls[active]
          ? placesAround(container, lineEls, active)
          : null;
      container.classList.add('is-browsed');
      if (before) {
        bringUp(lineEls[active]);
        wave(container, lineEls, active, before, glide);
      }
      clearTimeout(manualTimer);
      manualTimer = setTimeout(() => {
        manualScrollRef.current = false;
        container.classList.remove('is-browsed');
        syncRef.current?.(true);
      }, MANUAL_SCROLL_MS);
    };
    container.addEventListener('wheel', markManual, { passive: true });
    container.addEventListener('touchstart', markManual, { passive: true });

    void invoke('audio_set_lyrics_timeline', {
      lines: items.map((item) => ({ timeSecs: item.time })),
    });

    // Active item from the real playback position, so it's right after opening the
    // panel mid-track, after a seek and after clicking a line.
    const itemAt = (t: number) => {
      let lo = 0;
      let hi = items.length - 1;
      let found = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (comes[mid] <= t) {
          found = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return found;
    };

    const paintGap = (el: HTMLElement, item: LyricItem, t: number) => {
      const p = clamp01((t - item.time) / (item.end - GAP_LEAVE_SECS - item.time));
      const dots = el.querySelectorAll<HTMLElement>('.lyric-gap-dots > i');
      dots.forEach((dot, i) => {
        dot.style.setProperty('--fill', String(clamp01(p * dots.length - i)));
      });
      el.toggleAttribute('data-leaving', item.end - t < GAP_LEAVE_SECS);
      const count = el.querySelector<HTMLElement>('.lyric-gap-count');
      const left = String(Math.max(1, Math.ceil(item.end - t)));
      if (count && count.textContent !== left) count.textContent = left;
    };

    const paint = (t: number, jump: boolean) => {
      const now = performance.now();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const item = items[active];
      const el = lineEls[active];
      if (item?.gap && el) paintGap(el, item, t);
      const still = REDUCED_MOTION.matches;
      if (sung && item) {
        const elapsed = t - item.time + (item.timed ? 0 : LEAD_SECS);
        sung.light(elapsed, still);
        // Without frames (paused, hidden) the springs would hang half-way.
        if (!still) sung.move(elapsed, jump || !raf ? null : dt);
      }
      if (leaving.length)
        leaving = leaving.filter((line) => {
          if (raf && line.move(0, dt)) return true;
          line.clear();
          return false;
        });
    };

    const bringUp = (line: HTMLElement) => {
      container.scrollTop = heightOf(container, line);
    };
    const setActive = (idx: number, jump: boolean) => {
      const prev = active;
      // A break that stops being active forgets its progress: no frozen "●●○ 1" left behind.
      if (prev >= 0 && prev !== idx && items[prev]?.gap && lineEls[prev]) {
        for (const dot of lineEls[prev].querySelectorAll<HTMLElement>('.lyric-gap-dots > i'))
          dot.style.removeProperty('--fill');
        lineEls[prev].removeAttribute('data-leaving');
        const count = lineEls[prev].querySelector<HTMLElement>('.lyric-gap-count');
        if (count) count.textContent = '';
      }
      active = idx;
      if (idx !== prev) {
        if (sung) {
          sung.live = false;
          leaving.push(sung);
        }
        const item = items[idx];
        sung = item && !item.gap && lineEls[idx] ? new SungLine(lineEls[idx], item, taste) : null;
      }
      const smooth =
        !jump && prev >= 0 && Math.abs(idx - prev) <= 2 && !REDUCED_MOTION.matches && idx >= 0;
      const before = smooth ? placesAround(container, lineEls, idx) : null;
      for (const [i, line] of lineEls.entries()) {
        const state =
          i === idx
            ? 'active'
            : i === idx - 1
              ? 'past-near'
              : i === idx + 1
                ? 'next-near'
                : idx >= 0 && i < idx
                  ? 'past'
                  : 'next';
        if (line.dataset.state !== state) line.dataset.state = state;
        // Depth: blur and fade grow with the distance from the sung line.
        const d = idx >= 0 ? String(Math.min(Math.abs(i - idx), 6)) : '3';
        if (line.style.getPropertyValue('--d') !== d) line.style.setProperty('--d', d);
        line.toggleAttribute('data-layer', LAYERS && idx >= 0 && Math.abs(i - idx) <= LAYER_SPAN);
      }
      const el = lineEls[idx];
      if (el && !manualScrollRef.current && !pickingRef.current) bringUp(el);
      // Next line: the view moves at once and the lines catch up on a spring, each a little later
      // the farther it is from the sung one (a wave). Opening or jumping snaps instead.
      if (before) wave(container, lineEls, idx, before, glide);
    };

    /** Near this line the text stands while nobody knows which one is sung. */
    const waitAt = (idx: number) => {
      for (const [i, line] of lineEls.entries()) {
        const turn = i - idx + LIT_ABOVE;
        line.toggleAttribute('data-turn', turn >= 0 && turn <= LIT_ABOVE + LIT_BELOW);
        line.style.setProperty('--turn', String(turn));
      }
      if (!manualScrollRef.current) bringUp(lineEls[idx]);
    };

    const sync = (jump = false) => {
      if (lineEls.length === 0) return;
      const t = getCurrentTime();
      const near = itemAt(t);
      const idx = stillRef.current ? -1 : near;
      if (idx !== active || jump) setActive(idx, jump);
      if (stillRef.current && (seen === null || Math.abs(t - seen) > WOUND_SECS))
        waitAt(Math.max(0, near));
      seen = stillRef.current ? t : null;
      paint(t, jump);
    };
    syncRef.current = sync;
    sync(true);

    // Position ticks keep it right while paused/seeking; rAF makes the light, the words
    // and the gap dots move smoothly while playing.
    const unsubTime = subscribe(() => sync());
    const frame = () => {
      raf = requestAnimationFrame(frame);
      sync();
    };
    const stopFrames = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const applyState = () => {
      const paused = !usePlayerStore.getState().isPlaying;
      container.classList.toggle('lyrics-paused', paused);
      stopFrames();
      last = 0;
      if (!paused && !document.hidden && !REDUCED_MOTION.matches)
        raf = requestAnimationFrame(frame);
    };
    applyState();
    // A panel under the text takes a part of its height: the sung line glides to its new place.
    const watch = new ResizeObserver(() => {
      if (!lineEls[active] || manualScrollRef.current || pickingRef.current) return;
      const before = placesAround(container, lineEls, active);
      bringUp(lineEls[active]);
      if (!REDUCED_MOTION.matches) wave(container, lineEls, active, before, glide);
    });
    watch.observe(container);
    REDUCED_MOTION.addEventListener('change', applyState);
    const unsubPlayer = usePlayerStore.subscribe((s, prev) => {
      if (s.isPlaying !== prev.isPlaying) applyState();
    });
    document.addEventListener('visibilitychange', applyState);

    return () => {
      container.removeEventListener('wheel', markManual);
      container.removeEventListener('touchstart', markManual);
      document.removeEventListener('visibilitychange', applyState);
      clearTimeout(manualTimer);
      watch.disconnect();
      stopFrames();
      // The words stay on the page when only the way they move has changed.
      for (const line of sung ? [sung, ...leaving] : leaving) line.clear();
      REDUCED_MOTION.removeEventListener('change', applyState);
      void invoke('audio_clear_lyrics_timeline');
      unsubTime();
      syncRef.current = null;
      unsubPlayer();
    };
  }, [items, motion, force, ahead]);

  // Back to the sung line when the listener is done, or changed their mind.
  useEffect(() => {
    if (!picking) syncRef.current?.(true);
  }, [picking]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the voice said nothing about the lines
  useEffect(() => syncRef.current?.(), [still]);

  // The line to wait for stands where the sung one would.
  const awaited = items.find((item) => next !== undefined && Math.abs(item.time - next) < 0.01);
  useEffect(() => {
    const container = containerRef.current;
    const line = awaited && container?.querySelector<HTMLElement>('.lyric-line[data-next]');
    if (!container || !line || manualScrollRef.current) return;
    const behavior = REDUCED_MOTION.matches ? 'auto' : 'smooth';
    container.scrollTo({ top: heightOf(container, line), behavior });
  }, [awaited]);

  const size = useSettingsStore((state) => state.lyricsSize);
  const soft = useSettingsStore((state) => state.lyricsSoft);
  const jumpTo = (time: number) => {
    if (onPick) return;
    manualScrollRef.current = false;
    containerRef.current?.classList.remove('is-browsed');
    seek(time);
    syncRef.current?.(true);
  };

  return (
    <div
      ref={containerRef}
      className="lyrics-scroll scrollbar-hide"
      style={{ '--lyric-scale': LYRIC_SCALE[size] } as React.CSSProperties}
      data-motion={motion}
      data-sharp={soft ? undefined : ''}
      data-duet={duet || undefined}
      data-picking={picking || undefined}
      data-still={still || undefined}
    >
      {items.map((item) =>
        item.gap ? (
          <div
            key={`g-${item.time}`}
            className="lyric-line lyric-gap"
            onClick={() => jumpTo(Math.max(item.time, item.end - 0.6))}
          >
            <span className="lyric-gap-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="lyric-gap-count" />
          </div>
        ) : (
          <div
            key={`l-${item.time}-${item.lead.text}`}
            dir="auto"
            className="lyric-line"
            data-side={item.side}
            data-next={item === awaited || undefined}
            data-flow={item.backwards ? 'backwards' : undefined}
            onClick={() => (onPick ? onPick(item.time) : jumpTo(item.time))}
          >
            <Part part={item.lead} />
            {item.behind.length > 0 && (
              <span className="lyric-behind">
                {item.behind.map((part) => (
                  <Part key={`${part.start}-${part.text}`} part={part} />
                ))}
              </span>
            )}
          </div>
        ),
      )}
      <div className="h-[45vh]" />
    </div>
  );
});
