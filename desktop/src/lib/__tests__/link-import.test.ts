import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { ImportJob } from '../../stores/imports.ts';

const user = 'soundcloud:users:42';
const urn = (id: number) => `soundcloud:tracks:${id}`;
const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** SoundCloud as the import sees it: its playlists, and what it refuses. */
const cloud = {
  user: user as string | null,
  signedIn: () => {},
  playlists: new Map<string, string[]>(),
  /** Tracks of a playlist the server has read so far; all of them when not set. */
  known: null as number | null,
  /** SoundCloud only queues new playlists: they have a number for the time being. */
  queues: false,
  /** Asked before every request; a number is the status to refuse it with. */
  refuse: (_method: string, _path: string): number | null => null,
  writes: [] as string[],
  answer(path: string, init?: RequestInit): unknown {
    const { pathname } = new URL(path, 'https://fixture.invalid');
    const [, kind, id, part] = pathname.split('/').map(decodeURIComponent);
    if (kind === 'tracks' && !id) return { collection: [] };
    if (kind === 'tracks') return { urn: id, title: id, user: { urn: user } };
    const sent = init?.body ? JSON.parse(String(init.body)).playlist : null;
    const tracks = sent?.tracks.map((track: { urn: string }) => track.urn);
    if (init?.method) cloud.writes.push(`${init.method} ${tracks.length}`);
    if (init?.method === 'POST') {
      const made = `soundcloud:playlists:${cloud.playlists.size + 1}`;
      if (cloud.queues) return { urn: 'new:5f3c' };
      cloud.playlists.set(made, tracks);
      return { urn: made };
    }
    if (init?.method === 'PUT') return cloud.playlists.set(id, tracks);
    const list = cloud.playlists.get(id) ?? [];
    if (!part)
      return { urn: id, user: { urn: user }, track_count: list.length, last_modified: 'x' };
    const page = Number(new URL(path, 'https://fixture.invalid').searchParams.get('page'));
    const seen = list.slice(0, cloud.known ?? list.length);
    return {
      collection: seen.slice(page * 200, (page + 1) * 200).map((it) => ({ urn: it })),
      page,
      has_more: (page + 1) * 200 < seen.length,
      sync: cloud.known === null ? null : { status: 'refreshing', lastCompletedAt: null },
    };
  },
};

const modules: Record<string, string> = {
  sonner: 'export const toast={success:()=>{},error:()=>{}}',
  '../i18n': 'export default {t:(key)=>key}',
  './query-client': 'export const queryClient={invalidateQueries:async()=>{}}',
  './site-lists': "export const readSitePlaylist=async()=>{throw new Error('HTTP 404')}",
  './live-session': "export const getSessionRevision=()=>1, getSessionId=()=>'fixture'",
  '../stores/auth': `const now=()=>({sessionId:'fixture',user:t.user&&{urn:t.user}});
     export const useAuthStore={getState:now,subscribe:(cb)=>{t.signedIn=()=>cb(now());return()=>{t.signedIn=()=>{}}}}`,
  './api': `
    export class ApiError extends Error { constructor(status) { super('API ' + status); this.status = status; } }
    export const api = async (path, init) => {
      const status = t.refuse(init?.method ?? 'GET', path);
      if (status) throw new ApiError(status);
      return t.answer(path, init);
    };`,
};
const storage = fileURLToPath(
  new URL('../../../tests/independent/volatile-storage.ts', import.meta.url),
);
let server: Awaited<ReturnType<typeof createServer>>;
let runImport: typeof import('../link-import.ts').runImport;
let resumeImports: typeof import('../link-import.ts').resumeImports;
let store: typeof import('../../stores/imports.ts').useImportsStore;

before(async () => {
  Object.assign(globalThis, { __importFixture: cloud });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    ssr: { noExternal: ['sonner', /^@tauri-apps/] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'soundcloud-side',
        enforce: 'pre',
        resolveId: (id) =>
          id.endsWith('/tauri-storage')
            ? storage
            : Object.hasOwn(modules, id)
              ? `\0import:${id}`
              : null,
        load: (id) =>
          id.startsWith('\0import:')
            ? `const t=globalThis.__importFixture;\n${modules[id.slice(8)]}`
            : null,
      },
    ],
  });
  ({ runImport, resumeImports } = await server.ssrLoadModule('/src/lib/link-import.ts'));
  ({ useImportsStore: store } = await server.ssrLoadModule('/src/stores/imports.ts'));
});
after(() => server?.close());
beforeEach(() => {
  cloud.playlists.clear();
  cloud.known = null;
  cloud.queues = false;
  cloud.refuse = () => null;
  cloud.writes.length = 0;
  store.setState({ jobs: [] });
});

const add = (ids: number[]) =>
  store.getState().add(
    'Mix',
    ids.map((id) => ({ urn: urn(id), artist: 'Artist', title: `Song ${id}` }) as never),
  );
const job = () => store.getState().jobs[0];
const states = () => job().rows.map((row) => row.state);

test('a playlist the server has not read to its end is not written over', async () => {
  const id = add([1, 2, 9]);
  cloud.playlists.set('soundcloud:playlists:1', [1, 2, 3, 4].map(urn));
  store.getState().update(id, { playlistUrn: 'soundcloud:playlists:1' });
  cloud.known = 1;
  await runImport(id);
  assert.deepEqual(cloud.writes, []);
  assert.equal(job().status, 'paused');
  cloud.known = null;
  await runImport(id);
  assert.equal(job().status, 'done');
  assert.deepEqual(cloud.playlists.get('soundcloud:playlists:1'), [1, 2, 3, 4, 9].map(urn));
});

test('an import that broke off goes on with the playlists it has made', async () => {
  const id = add(numbers(1001));
  let posts = 0;
  cloud.refuse = (method) => (method === 'POST' && ++posts === 3 ? 503 : null);
  await runImport(id);
  assert.equal(job().status, 'paused');
  assert.equal(job().playlistUrn, 'soundcloud:playlists:1');
  await runImport(id);
  assert.equal(job().status, 'done');
  assert.deepEqual(
    [...cloud.playlists.values()].map((tracks) => tracks.length),
    [500, 500, 1],
  );
  assert.equal(new Set([...cloud.playlists.values()].flat()).size, 1001);
  assert.deepEqual(job().extraPlaylistUrns, ['soundcloud:playlists:2', 'soundcloud:playlists:3']);
});

test('an import left in the middle waits until the account is known', async () => {
  add([1, 2]);
  cloud.user = null;
  resumeImports();
  await setTimeout(20);
  assert.deepEqual(states(), ['pending', 'pending']);
  cloud.user = user;
  cloud.signedIn();
  while (job().status === 'running') await setTimeout(5);
  assert.equal(job().status, 'done');
  assert.deepEqual(cloud.writes, ['POST 2']);
});

test('a playlist that SoundCloud has only queued is not made a second time', async () => {
  const id = add([1, 2]);
  cloud.queues = true;
  await runImport(id);
  assert.equal(job().status, 'done');
  assert.equal(job().playlistUrn, undefined);
  await runImport(id);
  // An earlier version kept the number for the time being as if it were the playlist.
  store.getState().update(id, { playlistUrn: 'new:5f3c' });
  await runImport(id);
  assert.equal(job().status, 'done');
  assert.deepEqual(cloud.writes, ['POST 2']);
});

test('a song removed from the playlist by hand does not come back', async () => {
  const id = add([1, 2, 3]);
  cloud.refuse = (_method, path) => (path.endsWith('3') ? 404 : null);
  await runImport(id);
  assert.deepEqual(states(), ['found', 'found', 'missing']);
  cloud.playlists.set('soundcloud:playlists:1', [urn(1)]);
  cloud.refuse = () => null;
  store.getState().requeueMissing(id);
  await runImport(id);
  assert.deepEqual(cloud.playlists.get('soundcloud:playlists:1'), [1, 3].map(urn));
  // Once more, with nothing new to add.
  await runImport(id);
  assert.deepEqual(cloud.playlists.get('soundcloud:playlists:1'), [1, 3].map(urn));
});

test('an import of an earlier version knows what it had saved', () => {
  const rows = [1, 2].map((key) => ({ key, state: 'found', track: { urn: urn(key) } }));
  const old = (status: string, playlistUrn?: string) => ({ status, playlistUrn, rows });
  const jobs = [old('done', 'soundcloud:playlists:1'), old('done'), old('paused', 'x')];
  const read = store.persist.getOptions().migrate?.({ jobs }, 1) as { jobs: ImportJob[] };
  assert.deepEqual(
    read.jobs.map((it) => it.savedUrns),
    [[1, 2].map(urn), undefined, undefined],
  );
});

test('found tracks fill the room in the playlists first', async () => {
  const id = add(numbers(502));
  cloud.playlists.set('soundcloud:playlists:1', numbers(499).map(urn));
  store.getState().update(id, { playlistUrn: 'soundcloud:playlists:1' });
  await runImport(id);
  assert.deepEqual(cloud.writes, ['PUT 500', 'POST 2']);
});

test('an import stops when SoundCloud refuses everything, not one track', async () => {
  const id = add([1, 2]);
  cloud.refuse = () => 403;
  await runImport(id);
  assert.equal(job().status, 'paused');
  assert.deepEqual(states(), ['pending', 'pending']);
});

test('too many requests stop the import, a closed track is only left out', async () => {
  const id = add([1, 2, 3]);
  cloud.refuse = (_method, path) => (path.endsWith('3') ? 429 : path.endsWith('2') ? 403 : null);
  await runImport(id);
  assert.equal(job().status, 'paused');
  assert.deepEqual(states(), ['found', 'missing', 'pending']);
  assert.deepEqual(cloud.writes, []);
  cloud.refuse = () => null;
  await runImport(id);
  assert.equal(job().status, 'done');
  assert.deepEqual(states(), ['found', 'missing', 'found']);
  assert.deepEqual(cloud.playlists.get('soundcloud:playlists:1'), [urn(1), urn(3)]);
});
