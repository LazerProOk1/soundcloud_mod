import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const playlist = 'soundcloud:playlists:8';
const user = 'soundcloud:users:42';
const urn = (id: number) => `soundcloud:tracks:${id}`;
type Api = (path: string, init?: RequestInit) => Promise<unknown>;
const transport = { owner: user, revision: 1, send: null as Api | null };
const writes: string[][] = [];

function fixture(existing: string[]) {
  transport.owner = user;
  transport.revision = 1;
  writes.length = 0;
  transport.send = async (path, init) => {
    const url = new URL(path, 'https://fixture.invalid');
    if (init?.method === 'PUT') {
      const {
        playlist: { tracks },
      } = JSON.parse(String(init.body)) as {
        playlist: { tracks: { urn: string }[] };
      };
      writes.push(tracks.map((track) => track.urn));
      return {};
    }
    if (url.pathname.endsWith('/tracks')) {
      assert.equal(url.searchParams.get('access'), 'playable,preview,blocked');
      const page = Number(url.searchParams.get('page'));
      const limit = Number(url.searchParams.get('limit'));
      return {
        collection: existing.slice(page * limit, (page + 1) * limit).map((id) => ({ urn: id })),
        page,
        has_more: (page + 1) * limit < existing.length,
      };
    }
    assert.equal(new Headers(init?.headers).get('Cache-Control'), 'no-cache');
    return {
      urn: playlist,
      track_count: existing.length,
      last_modified: 'fixture-stamp',
      user: { urn: user },
    };
  };
}

let vite: Awaited<ReturnType<typeof createServer>>;
let append: typeof import('../playlist-append.ts').appendToOwnedPlaylist;
let saveOrder: typeof import('../playlist-append.ts').saveOwnedOrder;
before(async () => {
  Object.assign(globalThis, { __playlistFixture: transport });
  const boundaries: Record<string, string> = {
    './api': 'export const api=(...args)=>t.send(...args)',
    './live-session': "export const getSessionRevision=()=>t.revision, getSessionId=()=> 'fixture'",
    '../stores/auth':
      "export const useAuthStore={getState:()=>({sessionId:'fixture',user:{urn:t.owner}})}",
  };
  vite = await createServer({
    appType: 'custom',
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'synthetic-playlist-transport',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(boundaries, id) ? `\0append:${id}` : null),
        load: (id) =>
          id.startsWith('\0append:')
            ? `const t=globalThis.__playlistFixture;\n${boundaries[id.slice(8)]}`
            : null,
      },
    ],
  });
  ({ appendToOwnedPlaylist: append, saveOwnedOrder: saveOrder } = await vite.ssrLoadModule(
    '/src/lib/playlist-append.ts',
  ));
});
after(async () => vite?.close());

test('append preserves ordered duplicates already in the playlist, deduplicating only new tracks', async () => {
  fixture([urn(1), urn(1), urn(2)]);
  assert.equal(await append(playlist, [urn(2), urn(3), urn(3)]), 'added');
  assert.deepEqual(writes, [[urn(1), urn(1), urn(2), urn(3)]]);
});

test('one append per playlist can own the verified snapshot at a time', async () => {
  fixture([urn(1)]);
  const send = transport.send!;
  const gate = Promise.withResolvers<void>();
  let first = true;
  transport.send = async (...args) => {
    if (first) {
      first = false;
      await gate.promise;
    }
    return send(...args);
  };
  const inflight = append(playlist, [urn(2)]);
  try {
    await assert.rejects(append(playlist, [urn(3)]), /complete playlist/);
  } finally {
    gate.resolve();
  }
  await inflight;
  assert.deepEqual(writes, [[urn(1), urn(2)]]);
});

test('account generation change during pagination aborts even if the same owner is active again', async () => {
  fixture(Array.from({ length: 205 }, (_, i) => urn(i + 1)));
  const send = transport.send!;
  transport.send = async (path, init) => {
    const response = await send(path, init);
    if (path.includes('&page=1&')) transport.revision += 2;
    return response;
  };
  await assert.rejects(append(playlist, [urn(999)]), /complete playlist/);
  assert.deepEqual(writes, []);
});

test('a playlist at its 500-track limit is never sent as an oversized replacement', async () => {
  fixture(Array.from({ length: 500 }, (_, i) => urn(i + 1)));
  await assert.rejects(append(playlist, [urn(501)]), /Playlist is full/);
  assert.deepEqual(writes, []);
});

test('a session change after sending PUT is an unknown result, never a safe-to-retry preflight error', async () => {
  fixture([urn(1)]);
  const send = transport.send!;
  transport.send = async (path, init) => {
    const response = await send(path, init);
    if (init?.method === 'PUT') transport.revision++;
    return response;
  };
  await assert.rejects(append(playlist, [urn(2)]), /could not be confirmed/);
  assert.deepEqual(writes, [[urn(1), urn(2)]]);
});

test('a saved order keeps the tracks that the page could not show', async () => {
  fixture([urn(1), urn(9), urn(2), urn(3)]);
  await saveOrder(playlist, [urn(1), urn(2), urn(3)], [urn(3), urn(1), urn(4)]);
  assert.deepEqual(writes, [[urn(3), urn(1), urn(9), urn(4)]]);
});
