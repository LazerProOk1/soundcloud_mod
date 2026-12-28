import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

const track = (id: number) => ({ urn: `soundcloud:tracks:${id}`, title: `Song ${id}` }) as never;

/** The engine as the window sees it. */
const engine = {
  /** How each run of `cacheLikedTracks` ends. */
  ends: [] as { phase: string; failed: number }[],
  /** What the other sources answer for a track; a text is thrown. */
  found: (_urn: string): string | null => null,
  runs: [] as string[][],
  asked: [] as string[],
  told: [] as string[],
  listeners: new Set<(event: unknown) => void>(),
  run(entries: { urn: string }[]) {
    engine.runs.push(entries.map((entry) => entry.urn));
    const { phase, failed } = engine.ends.shift() ?? { phase: 'done', failed: 0 };
    const payload = { phase, failed, total: entries.length, done: entries.length, skipped: 0 };
    for (const listener of [...engine.listeners]) listener({ payload });
  },
  find(urn: string) {
    engine.asked.push(urn);
    const error = engine.found(urn);
    if (error) throw error;
  },
};

const modules: Record<string, string> = {
  sonner: 'export const toast={error:(text)=>t.told.push(text)}',
  '../i18n': 'export default {t:(key)=>key}',
  '@tauri-apps/api/core': 'export const invoke=async(_,{urn})=>t.find(urn)',
  '@tauri-apps/api/event':
    'export const listen=async(_,cb)=>{t.listeners.add(cb);return()=>t.listeners.delete(cb)}',
  './cache': 'export const cacheLikedTracks=async(it)=>t.run(it),listCachedUrns=async()=>[]',
  './cache-kind': "export const isRunOver=({phase})=>phase!=='start'&&phase!=='progress'",
  './api': 'export const buildStorageUrls=()=>[],streamFallbackUrls=()=>[],getSessionId=()=>null',
  './lyrics-fetch': 'export const cacheLyricsForTracks=async()=>{}',
  './track-display': "export const getArtistDisplay=()=>({primary:''}),getDisplayTitle=()=>''",
  '../stores/settings': `export const useSettingsStore={getState:()=>({
    highQualityStreaming:true,musicSources:[{id:'zaycev',enabled:true}]})}`,
};
let server: Awaited<ReturnType<typeof createServer>>;
let download: typeof import('../offline-download.ts').downloadTracksForOffline;

before(async () => {
  Object.assign(globalThis, { __offlineFixture: engine });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    ssr: { noExternal: ['sonner', /^@tauri-apps/] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'engine-side',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(modules, id) ? `\0offline:${id}` : null),
        load: (id) =>
          id.startsWith('\0offline:')
            ? `const t=globalThis.__offlineFixture;\n${modules[id.slice(9)]}`
            : null,
      },
    ],
  });
  ({ downloadTracksForOffline: download } = await server.ssrLoadModule(
    '/src/lib/offline-download.ts',
  ));
});
after(() => server?.close());
beforeEach(() => {
  engine.ends = [];
  engine.found = () => null;
  for (const list of [engine.runs, engine.asked, engine.told]) list.length = 0;
});

test('tracks that did not come are looked for in the other sources', async () => {
  engine.ends = [{ phase: 'done', failed: 2 }];
  engine.found = (urn) => (urn.endsWith('1') ? 'not found' : null);
  await download([track(1), track(2)]);
  assert.deepEqual(engine.asked, ['soundcloud:tracks:1', 'soundcloud:tracks:2']);
  assert.deepEqual(engine.runs[1], ['soundcloud:tracks:2']);
  assert.deepEqual(engine.told, []);
});

test('a full disk ends the download, and the listener is told', { timeout: 5000 }, async () => {
  engine.ends = [{ phase: 'full', failed: 1 }];
  await download([track(1), track(2)]);
  assert.deepEqual(engine.asked, []);
  assert.deepEqual(engine.told, ['trackList.diskFull']);
});

test('the disk may fill up during the search in the other sources', async () => {
  engine.ends = [{ phase: 'done', failed: 3 }];
  engine.found = (urn) =>
    urn.endsWith('2') ? 'Cache write failed: the disk is full (no storage space)' : null;
  await download([track(1), track(2), track(3)]);
  assert.deepEqual(engine.asked, ['soundcloud:tracks:1', 'soundcloud:tracks:2']);
  // What was found before is still moved to the protected folder.
  assert.deepEqual(engine.runs[1], ['soundcloud:tracks:1']);
  assert.deepEqual(engine.told, ['trackList.diskFull']);
});
