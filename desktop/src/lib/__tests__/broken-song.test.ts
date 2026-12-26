import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { Track } from '../../stores/player.ts';

// The real player and queue; only the native side and the disk are replaced.
const song = (id: number) =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `Song ${id}`,
    duration: 60_000,
    user: {},
  }) as Track;
const native = {
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
  answers: {
    audio_load_file: { duration_secs: 60 },
    track_get_cache_info: { path: '/song', bytes: 1, codec: null, source: null },
  } as Record<string, unknown>,
};
const modules: Record<string, string> = {
  '@tauri-apps/api/event':
    'export const listen=async(name,cb)=>{t.listeners.set(name,cb);return()=>{}},emit=async()=>{}',
  './diagnostics':
    'export const trackAsync=(_,p)=>p,logHttpFailure=()=>{},logHttpError=()=>{},trackedInvoke=async(command)=>t.answers[command]??null',
};
const storage = fileURLToPath(
  new URL('../../../tests/independent/volatile-storage.ts', import.meta.url),
);
let server: Awaited<ReturnType<typeof createServer>>;
let player: typeof import('../../stores/player.ts').usePlayerStore;
let seek: typeof import('../audio.ts').seek;

before(async () => {
  Object.assign(globalThis, {
    __brokenSong: native,
    window: { __TAURI_INTERNALS__: { invoke: async () => null }, addEventListener: () => {} },
    fetch: () => Promise.reject(Error('No network in tests')),
  });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    define: { __APP_VERSION__: '"test"' },
    ssr: { noExternal: [/^@tauri-apps/] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'native-side',
        enforce: 'pre',
        resolveId: (id) =>
          id.endsWith('/tauri-storage')
            ? storage
            : Object.hasOwn(modules, id)
              ? `\0native:${id}`
              : null,
        load: (id) =>
          id.startsWith('\0native:')
            ? `const t=globalThis.__brokenSong;\n${modules[id.slice(8)]}`
            : null,
      },
    ],
  });
  ({ usePlayerStore: player } = await server.ssrLoadModule('/src/stores/player.ts'));
  ({ seek } = await server.ssrLoadModule('/src/lib/audio.ts'));
});
after(() => server?.close());

/** The first of two songs plays, and the listener has just moved to its middle. */
beforeEach(async () => {
  player.setState(player.getInitialState(), true);
  player.getState().play(song(1), [song(1), song(2)]);
  while (player.getState().isBuffering) await setTimeout(5);
  seek(30);
});
const ended = (broke: boolean) => native.listeners.get('audio:ended')!({ payload: broke });
const playing = () => player.getState().currentTrack?.id;

test('an end that comes too early after a seek is not believed', () => {
  ended(false);
  assert.equal(playing(), 1);
});

test('a broken file is left for the next song at once', () => {
  ended(true);
  assert.equal(playing(), 2);
  assert.equal(player.getState().isPlaying, true);
});

test('a broken file is not repeated', () => {
  player.setState({ repeat: 'one' });
  ended(true);
  assert.equal(playing(), 2);
});
