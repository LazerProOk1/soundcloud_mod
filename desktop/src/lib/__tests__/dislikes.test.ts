import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import type { Track } from '../../stores/player.ts';

const urn = (id: number) => `soundcloud:tracks:${id}`;
const song = (id: number) => ({ urn: urn(id), title: `Song ${id}` }) as Track;
type Api = (path: string, init?: RequestInit) => Promise<unknown>;
const server = { send: null as Api | null, asked: [] as string[], owner: null as string | null };

let vite: Awaited<ReturnType<typeof createServer>>;
let dislikes: typeof import('../dislikes.ts');
let session: typeof import('../live-session.ts');
let library: typeof import('../../stores/library-local.ts');
const qc = { invalidateQueries: async () => {} } as never;

before(async () => {
  Object.assign(globalThis, { __dislikesFixture: server });
  const boundaries: Record<string, string> = {
    // Like the real one, it turns away an answer that comes after the session was changed.
    './api': `import { getSessionRevision } from '/src/lib/live-session.ts';
      export async function api(path, init) {
        const revision = getSessionRevision();
        t.asked.push(path);
        const answer = await t.send(path, init).catch((error) => ({ error }));
        if (revision !== getSessionRevision()) throw new DOMException('Session changed', 'AbortError');
        if (answer?.error) throw answer.error;
        return answer;
      }`,
    './events': 'export const recordEvent=()=>{}',
    '../stores/auth':
      'export const useAuthStore=Object.assign((pick)=>pick({ownerUrn:t.owner}),{getState:()=>({ownerUrn:t.owner})})',
    '../lib/tauri-storage':
      'export const tauriStorage={getItem:async()=>null,setItem:async()=>{},removeItem:async()=>{}}',
  };
  vite = await createServer({
    appType: 'custom',
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'synthetic-dislikes-server',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(boundaries, id) ? `\0dislikes:${id}` : null),
        load: (id) =>
          id.startsWith('\0dislikes:')
            ? `const t=globalThis.__dislikesFixture;\n${boundaries[id.slice('\0dislikes:'.length)]}`
            : null,
      },
    ],
  });
  dislikes = await vite.ssrLoadModule('/src/lib/dislikes.ts');
  session = await vite.ssrLoadModule('/src/lib/live-session.ts');
  library = await vite.ssrLoadModule('/src/stores/library-local.ts');
});
after(async () => vite?.close());

/** Opens an account whose list on the server is `ids`. */
function open(account: string, ids: (number | string)[]) {
  server.owner = `soundcloud:users:${account}`;
  server.send = async (path) =>
    path === '/dislikes/ids' ? { ids: ids.map(String) } : { disliked: false };
  session.setSessionId(`session-${account}`);
}

beforeEach(() => {
  session.setSessionId(null);
  // What an earlier test left; the account change alone is what the tests below are about.
  for (let id = 0; id < 50; id++) dislikes.setDislikedUrn(urn(id), false);
  library.useLibraryLocalStore.setState({ disliked: [] });
  server.asked.length = 0;
});

test('another account does not get the dislikes of the one before it, and loads its own', async () => {
  open('a', [1, 2]);
  await dislikes.loadAllDislikedIds();
  assert.equal(dislikes.isUrnDisliked(urn(1)), true);

  open('b', [3]);
  assert.equal(dislikes.isUrnDisliked(urn(1)), false, 'left at once, before the server answers');
  await dislikes.loadAllDislikedIds();
  assert.equal(dislikes.isUrnDisliked(urn(2)), false);
  assert.equal(dislikes.isUrnDisliked(urn(3)), true);

  open('a', [1]);
  await dislikes.loadAllDislikedIds();
  assert.equal(dislikes.isUrnDisliked(urn(1)), true);
  assert.equal(dislikes.isUrnDisliked(urn(3)), false);
});

test('signing out forgets the dislikes', async () => {
  open('a', [1]);
  await dislikes.loadAllDislikedIds();
  session.setSessionId(null);
  assert.equal(dislikes.isUrnDisliked(urn(1)), false);
});

test('the list is asked for once in a session, in either form of an id', async () => {
  open('a', [4, urn(5)]);
  await dislikes.loadAllDislikedIds();
  await dislikes.loadAllDislikedIds();
  assert.deepEqual(server.asked, ['/dislikes/ids']);
  assert.equal(dislikes.isUrnDisliked(urn(4)), true);
  assert.equal(dislikes.isUrnDisliked(urn(5)), true);
});

test('a list that comes after the account was changed is thrown away', async () => {
  open('a', []);
  const late = Promise.withResolvers<{ ids: string[] }>();
  server.send = () => late.promise;
  const loading = dislikes.loadAllDislikedIds();

  open('b', [7]);
  late.resolve({ ids: ['6'] });
  await loading;
  assert.equal(dislikes.isUrnDisliked(urn(6)), false);
  await dislikes.loadAllDislikedIds();
  assert.equal(dislikes.isUrnDisliked(urn(7)), true, 'the late list must not count as loaded');
});

test('a list that failed is asked for again', async () => {
  open('a', []);
  server.send = async () => {
    throw new Error('No network');
  };
  await dislikes.loadAllDislikedIds();
  open('a', [8]);
  await dislikes.loadAllDislikedIds();
  assert.equal(dislikes.isUrnDisliked(urn(8)), true);
});

test('the answer about one song belongs to the account that asked', async () => {
  open('a', []);
  const late = Promise.withResolvers<{ disliked: boolean }>();
  server.send = () => late.promise;
  const first = dislikes.fetchDislikeStatus(urn(9));

  open('b', []);
  server.send = async () => ({ disliked: true });
  const second = dislikes.fetchDislikeStatus(urn(9));
  late.resolve({ disliked: false });
  assert.equal(await first, false);
  assert.equal(await second, true, 'the second account asks for itself');
  assert.equal(server.asked.length, 2);
});

test('a dislike that fails after the account was changed leaves the other account alone', async () => {
  open('a', []);
  const late = Promise.withResolvers<unknown>();
  server.send = () => late.promise;
  const sending = dislikes.toggleDislike(qc, song(10), true);

  open('b', [10]);
  await dislikes.loadAllDislikedIds();
  late.reject(new Error('No network'));
  await sending;
  assert.equal(dislikes.isUrnDisliked(urn(10)), true);
});

test('a dislike without an answer is taken back in the same account', async () => {
  open('a', []);
  server.send = async () => {
    throw new Error('No network');
  };
  await dislikes.toggleDislike(qc, song(11), true);
  assert.equal(dislikes.isUrnDisliked(urn(11)), false);
  assert.deepEqual(library.useLibraryLocalStore.getState().disliked, []);
});

test('the list kept on the device is told apart by account', async () => {
  const kept = () =>
    library
      .dislikesOf(library.useLibraryLocalStore.getState().disliked, server.owner)
      .map((track) => track.urn);
  // Kept by an older version, which did not note the account: still shown.
  library.useLibraryLocalStore.setState({ disliked: [song(20)] });
  open('a', []);
  await dislikes.toggleDislike(qc, song(21), true);
  await dislikes.toggleDislike(qc, song(22), true);
  assert.deepEqual(kept(), [urn(22), urn(21), urn(20)]);

  open('b', []);
  assert.deepEqual(kept(), [urn(20)]);
  await dislikes.toggleDislike(qc, song(22), true);
  await dislikes.toggleDislike(qc, song(22), false);
  await dislikes.toggleDislike(qc, song(20), false);
  assert.deepEqual(kept(), []);

  open('a', []);
  assert.deepEqual(kept(), [urn(22), urn(21)], 'taking a dislike back in one account only');
});
