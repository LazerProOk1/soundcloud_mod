import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

// Run the real canvas effect. Replace only the drawing surface, frame driver and React host.
test('the idle home canvas draws on mount/resize without an endless Retina redraw loop', async () => {
  const cleanups: (() => void)[] = [];
  let frame: FrameRequestCallback | undefined;
  let onResize: (() => void) | undefined;
  let clears = 0;
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => {
        if (key === 'clearRect')
          return () => {
            clears++;
          };
        if (key === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        return () => {};
      },
    },
  );
  const canvas = {
    width: 0,
    height: 0,
    clientWidth: 1200,
    clientHeight: 260,
    getContext: () => ctx,
  };
  Object.assign(globalThis, {
    __waveFixture: { canvas, cleanups },
    window: { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: (fn: FrameRequestCallback) => {
      frame = fn;
      return 1;
    },
    cancelAnimationFrame: () => {
      frame = undefined;
    },
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      constructor(fn: () => void) {
        onResize = fn;
      }
      observe() {}
      disconnect() {}
    },
  });
  const flush = () => {
    const fn = frame;
    frame = undefined;
    fn?.(performance.now());
  };
  const boundaries: Record<string, string> = {
    'react/jsx-dev-runtime': 'export const jsxDEV=()=>null;',
    'react/jsx-runtime': 'export const jsx=()=>null;',
    react:
      'export default {memo: x => x, createElement:()=>null}; export const useRef=(x)=>({current:x===null ? globalThis.__waveFixture.canvas:x}), useEffect=fn=>{const cb=fn();if(cb)globalThis.__waveFixture.cleanups.push(cb)};',
    '../../../lib/audio': 'export const getCurrentTime=()=>0,getDuration=()=>0;',
    '../../../lib/audio-fft': 'export const subscribeAudioFft=()=>()=>{};',
  };
  const server = await createServer({
    configFile: false,
    ssr: { noExternal: ['react'] },
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'synthetic-wave-host',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(boundaries, id) ? '\0wave:' + id : null),
        load: (id) => (id.startsWith('\0wave:') ? boundaries[id.slice(6)] : null),
      },
    ],
  });
  try {
    const { WaveStage } = await server.ssrLoadModule(
      '/src/components/music/soundwave/wave-stage.tsx',
    );
    WaveStage({ active: false });
    flush();
    assert.equal(clears, 1);
    assert.equal(frame, undefined, 'idle waveform must not schedule another paint');
    canvas.clientWidth = 900;
    onResize?.();
    flush();
    assert.equal(clears, 2);
    assert.equal(canvas.width, 1800);
    for (const stop of cleanups.splice(0)) stop();
    WaveStage({ active: true });
    flush();
    assert.ok(frame, 'music still animates');
  } finally {
    for (const stop of cleanups.splice(0)) stop();
    await server.close();
  }
});
