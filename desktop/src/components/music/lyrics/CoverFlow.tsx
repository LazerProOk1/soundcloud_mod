/** The cover as a living light behind the lyrics: its colours flow slowly and swell with the bass. */
import React, { useEffect, useRef } from 'react';
import { subscribeAudioFft } from '../../../lib/audio-fft';
import { hexToRgbTriplet } from '../../../lib/color';
import { createFlowPainter, type FlowPainter } from '../../../lib/cover-flow-gl';
import { loadCover } from '../../../lib/cover-image';
import { coverScene, scene } from '../../../lib/scene';
import { usePlayerStore } from '../../../stores/player';
import './lyrics.css';

/** Nothing in it is sharp, so it is painted small and stretched. */
const SHRINK = 6;
const FRAME_MS = 32;
const MIX_SECS = 1.4;

interface Flow {
  painter: FlowPainter;
  mix: number;
  painted: boolean;
  wake: () => void;
}

export const CoverFlow = React.memo(function CoverFlow({ artwork }: { artwork: string | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<Flow | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // A canvas of its own for every run: the one given back below cannot be painted on again.
    const canvas = document.createElement('canvas');
    const painter = createFlowPainter(canvas);
    if (!painter) return;
    canvas.style.visibility = 'hidden';
    box.append(canvas);
    const uncover = coverScene();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    let last = 0;
    let time = Math.random() * 60;
    let pace = 1;
    let bass = 0;
    let beat = 0;
    let side = [0, 0, 0];

    const paint = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      const gap = now - last;
      if (last && gap < FRAME_MS - 4) {
        raf = requestAnimationFrame(paint);
        return;
      }
      const dt = last ? Math.min(0.1, gap / 1000) : 0;
      last = now;
      const playing = usePlayerStore.getState().isPlaying;
      flow.mix = still.matches ? 1 : Math.min(1, flow.mix + dt / MIX_SECS);
      // The colours keep drifting on a pause, only slower.
      pace += ((playing ? 1 : 0.3) - pace) * Math.min(1, dt * 1.5);
      beat += ((playing ? bass : 0) - beat) * Math.min(1, dt * (bass > beat ? 14 : 4));
      if (!still.matches) time += dt * (pace + beat * 0.8);
      const goal = hexToRgbTriplet(scene.track.side) ?? [0, 0, 0];
      const pull = still.matches || !dt ? 1 : Math.min(1, dt * 1.6);
      side = side.map((was, i) => was + (goal[i] / 255 - was) * pull);
      const t = flow.mix;
      painter.draw(time, t * t * (3 - 2 * t), still.matches ? 0 : beat, side);
      if (flow.painted) canvas.style.visibility = '';
      if (!still.matches) raf = requestAnimationFrame(paint);
      else last = 0;
    };
    const wake = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(paint);
    };
    const flow: Flow = { painter, mix: 1, painted: false, wake };
    flowRef.current = flow;

    const size = new ResizeObserver(() => {
      painter.resize(canvas.clientWidth / SHRINK, canvas.clientHeight / SHRINK);
      wake();
    });
    size.observe(canvas);
    const offSound = subscribeAudioFft((bins) => {
      let sum = 0;
      for (let i = 0; i < 6; i++) sum += bins[i] ?? 0;
      bass = Math.min(1, sum / 6);
    });
    document.addEventListener('visibilitychange', wake);
    still.addEventListener('change', wake);
    return () => {
      flowRef.current = null;
      cancelAnimationFrame(raf);
      size.disconnect();
      offSound();
      document.removeEventListener('visibilitychange', wake);
      still.removeEventListener('change', wake);
      painter.free();
      canvas.remove();
      uncover();
    };
  }, []);

  useEffect(() => {
    if (!artwork) return;
    let current = true;
    void loadCover(artwork).then((cover) => {
      const flow = flowRef.current;
      if (!current || !flow || !cover || !flow.painter.setCover(cover)) return;
      flow.mix = flow.painted ? 0 : 1;
      flow.painted = true;
      flow.wake();
    });
    return () => {
      current = false;
    };
  }, [artwork]);

  return <div ref={boxRef} className="cover-flow" aria-hidden="true" />;
});
