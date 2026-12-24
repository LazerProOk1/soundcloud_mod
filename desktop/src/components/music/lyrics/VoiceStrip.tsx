/** The voice of the song running under the place where it is heard now, with the lines of the text on it. */
import React, { useEffect, useRef } from 'react';
import { getCurrentTime } from '../../../lib/audio';
import type { LyricLine, LyricsFit } from '../../../lib/lyrics';

const SECOND = 52;
const HEIGHT = 76;
const VOICE_HEIGHT = 46;
const TICK = { top: 2, bottom: 54 };
/** Where the present moment stands: more of what comes next is seen than of what was. */
const NOW = 0.32;

interface Props {
  /** Loudness ten times a second; null while it is not known yet. */
  voice: number[] | null;
  /** The text before it was moved. */
  lines: LyricLine[];
  place: LyricsFit;
  /** The text was dragged by this many seconds. */
  onMove: (secs: number) => void;
}

export const VoiceStrip = React.memo(function VoiceStrip(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef(props);
  now.current = props;
  /** Seconds the text is being dragged by, and where the pointer took hold of it. */
  const drag = useRef({ from: null as number | null, by: 0 });

  useEffect(() => {
    const node = canvas.current;
    const paint = node?.getContext('2d');
    if (!node || !paint) return;
    const accent = getComputedStyle(node).getPropertyValue('--color-accent');
    const font = getComputedStyle(node).fontFamily;
    const drawn = { ...now.current.place };
    let width = 0;
    const size = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      node.width = width * devicePixelRatio;
      node.height = HEIGHT * devicePixelRatio;
    });
    size.observe(node);

    let frame = 0;
    const draw = (stamp: number) => {
      frame = requestAnimationFrame(draw);
      const { voice, lines, place } = now.current;
      const time = getCurrentTime();
      const head = width * NOW;
      // The lines glide to a new place, so that the eye can follow what has been found.
      drawn.shift +=
        (place.shift + drag.current.by - drawn.shift) * (drag.current.from === null ? 0.14 : 1);
      drawn.pace += (place.pace - drawn.pace) * 0.14;
      paint.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      paint.clearRect(0, 0, width, HEIGHT);

      const middle = (TICK.top + TICK.bottom) / 2;
      const first = Math.floor((time - head / SECOND) * 10);
      for (let i = first; i <= first + (width / SECOND) * 10 + 1; i++) {
        if (i < 0 || (voice && i >= voice.length)) continue;
        const x = head + (i / 10 - time) * SECOND;
        const tall = voice ? 3 + (voice[i] / 255) * (VOICE_HEIGHT - 3) : 3;
        const wait = 0.22 + 0.2 * Math.sin(i * 0.35 - stamp / 160);
        paint.fillStyle = `rgba(255,255,255,${voice ? (x < head ? 0.24 : 0.5) : wait})`;
        paint.beginPath();
        paint.roundRect(x, middle - tall / 2, 3, tall, 1.5);
        paint.fill();
      }

      paint.fillStyle = 'rgba(255,255,255,0.4)';
      paint.fillRect(head - 0.5, TICK.top, 1, TICK.bottom - TICK.top);
      paint.beginPath();
      paint.arc(head, TICK.top + 2, 2.5, 0, Math.PI * 2);
      paint.fill();

      const at = (line: LyricLine) => head + (line.time * drawn.pace + drawn.shift - time) * SECOND;
      paint.font = `500 12px ${font}`;
      paint.textBaseline = 'alphabetic';
      for (const [i, line] of lines.entries()) {
        const x = at(line);
        const next = i + 1 < lines.length ? at(lines[i + 1]) : Number.POSITIVE_INFINITY;
        if (x > width || next < 0 || !line.text.trim()) continue;
        const sung = x <= head && next > head;
        paint.fillStyle = sung ? accent : '#fff';
        paint.fillRect(x - 1, TICK.top, 2, TICK.bottom - TICK.top);
        paint.fillStyle = `rgba(255,255,255,${sung ? 0.95 : 0.6})`;
        paint.save();
        paint.beginPath();
        paint.rect(x, TICK.bottom, Math.max(0, next - x - 8), HEIGHT - TICK.bottom);
        paint.clip();
        paint.fillText(line.text, x, HEIGHT - 6);
        paint.restore();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
    };
  }, []);

  const release = () => {
    const { from, by } = drag.current;
    drag.current = { from: null, by: 0 };
    if (from !== null && Math.abs(by) > 0.02) props.onMove(by);
  };
  return (
    <canvas
      ref={canvas}
      // The same can be done with the buttons under it.
      aria-hidden="true"
      className="voice-strip"
      style={{ height: HEIGHT }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: e.clientX, by: 0 };
      }}
      onPointerMove={(e) => {
        const { from } = drag.current;
        if (from !== null) drag.current.by = (e.clientX - from) / SECOND;
      }}
      onPointerUp={release}
      onPointerCancel={release}
    />
  );
});
