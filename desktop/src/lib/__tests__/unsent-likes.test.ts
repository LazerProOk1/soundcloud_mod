import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createServer } from 'vite';
import { answerTo, withUnsent } from '../unsent-likes.ts';

const song = (id: number) => ({ urn: `soundcloud:tracks:${id}`, title: `Song ${id}` });
const wish = (id: number, liked: boolean) => ({ owner: 'me', track: song(id), liked });
const ids = (tracks: { urn: string }[]) => tracks.map((it) => it.urn.split(':')[2]).join(' ');

test('a list from the server shows the likes that it has not heard of', () => {
  const list = [song(1), song(2), song(3)];
  assert.equal(ids(withUnsent(list, [wish(8, true), wish(2, false), wish(9, true)])), '9 8 1 3');
  assert.equal(ids(withUnsent(list, [wish(2, true)])), '1 2 3');
  assert.equal(withUnsent(list, []), list);
});

test('only a refusal undoes a like', () => {
  const after = (status?: number, liked = true) =>
    answerTo(status ? Object.assign(Error(), { status }) : Error('Timeout'), liked);
  for (const status of [undefined, 401, 429, 503]) assert.equal(after(status), 'stop');
  assert.equal(after(500), 'later');
  assert.equal(after(400), 'refused');
  assert.equal(after(404), 'refused');
  assert.equal(after(404, false), 'done');
});

/* The real modules in Vite, with the server and the account in our hands. */

type Answer = number | 'silence' | (() => Promise<void>);
const state = {
  owner: 'me' as string | null,
  offline: false,
  asked: [] as string[],
  toasts: 0,
  answer: (_song: string): Answer => 200,
};
const store = (get: string) => `({getState:()=>(${get})})`;
const modules: Record<string, string> = {
  sonner: 'export const toast={error:()=>{t.toasts++}}',
  '../i18n': 'export default {t:k=>k}',
  '../stores/app-status': `export const useAppStatusStore=${store('{offlineBypass:t.offline}')}`,
  './auth': `export const useAuthStore=${store('{ownerUrn:t.owner,user:null}')}`,
  '../stores/auth': `export const useAuthStore=${store('{ownerUrn:t.owner,user:null}')}`,
  '../stores/player': 'export const usePlayerStore={}',
  './hooks': 'export const invalidateAllLikesCache=()=>{}',
  './dislikes': 'export const toggleDislike=()=>{},isUrnDisliked=()=>false',
  './events': 'export const recordEvent=()=>{}',
  './site-lists': 'export const noteReached=()=>{},noteTakenBack=()=>{}',
  './api': `export const api=async(path,{method})=>{
    const id=path.split('%3A').pop();
    t.asked.push((method==='POST'?'+':'-')+id);
    let answer=t.answer(id);
    if(typeof answer==='function'){await answer();answer=200}
    if(answer==='silence')throw Error('Timeout');
    if(answer>=400)throw Object.assign(Error(),{status:answer});
  }`,
};
let server: Awaited<ReturnType<typeof createServer>>;
let likes: typeof import('../likes.ts');
let toggle: typeof import('../like-toggle.ts');
let kept: typeof import('../../stores/unsent-likes.ts');
const disk = new Map<string, string>();
const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

before(async () => {
  Object.assign(globalThis, {
    __likesFixture: state,
    localStorage: {
      getItem: (key: string) => disk.get(key) ?? null,
      setItem: (key: string, value: string) => disk.set(key, value),
      removeItem: (key: string) => disk.delete(key),
    },
  });
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    ssr: { noExternal: ['sonner'] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'test-boundaries',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(modules, id) ? `\0fixture:${id}` : null),
        load: (id) =>
          id.startsWith('\0fixture:')
            ? `const t=globalThis.__likesFixture;\n${modules[id.slice(9)]}`
            : null,
      },
    ],
  });
  const load = (path: string) => server.ssrLoadModule(path);
  likes = (await load('/src/lib/likes.ts')) as typeof likes;
  toggle = (await load('/src/lib/like-toggle.ts')) as typeof toggle;
  kept = (await load('/src/stores/unsent-likes.ts')) as typeof kept;
});
after(async () => {
  qc.clear();
  await server?.close();
});
beforeEach(() => {
  Object.assign(state, { owner: 'me', offline: false, asked: [], toasts: 0, answer: () => 200 });
  kept.unsentSongs.useStore.setState({ likes: [] });
  for (const id of [1, 2, 3]) likes.setLikedUrn(song(id).urn, false);
});

const like = (id: number, liked = true) => toggle.setTrackLiked(qc, song(id) as never, liked);
const isLiked = (id: number) => likes.isUrnLiked(song(id).urn);
const waiting = () => ids(kept.unsentLikes().map((it) => it.track));

test('a like without an answer stays, outlives the app and goes later', async () => {
  state.answer = () => 'silence';
  assert.equal(await like(1), true);
  assert.equal(await like(2), true);
  assert.ok(isLiked(1) && isLiked(2));
  assert.equal(waiting(), '1 2');
  assert.match(disk.get('__sc_store_sc-unsent-likes') ?? '', /soundcloud:tracks:1.*tracks:2/);
  state.answer = () => 200;
  state.asked = [];
  await toggle.sendUnsentLikes(qc);
  assert.deepEqual(state.asked, ['+1', '+2']);
  assert.equal(waiting(), '');
  assert.ok(isLiked(1) && isLiked(2));
  assert.equal(state.toasts, 0);
});

test('a like that is refused goes out with a word about it', async () => {
  state.answer = () => 400;
  assert.equal(await like(1), false);
  assert.equal(isLiked(1), false);
  assert.equal(waiting(), '');
  assert.equal(state.toasts, 1);
});

test('one song the server stumbles over does not hold up the others', async () => {
  state.answer = (id) => (id === '1' ? 500 : 200);
  await Promise.all([like(1), like(2)]);
  assert.equal(waiting(), '1');
  assert.ok(isLiked(1) && isLiked(2));
});

test('the last wish wins, whatever the earlier one meets', async () => {
  for (const first of [200, 400] as const) {
    let answered = () => {};
    const slow = new Promise<void>((resolve) => {
      answered = resolve;
    });
    let calls = 0;
    state.asked = [];
    state.answer = () => {
      calls++;
      if (calls > 1) return 200;
      return async () => {
        await slow;
        if (first === 400) throw Object.assign(Error(), { status: 400 });
      };
    };
    const liked = like(1);
    const takenBack = like(1, false);
    answered();
    await Promise.all([liked, takenBack]);
    assert.deepEqual(state.asked, ['+1', '-1']);
    assert.equal(isLiked(1), false);
    assert.equal(waiting(), '');
  }
});

test('without a network nothing is asked, and another account sends nothing of it', async () => {
  state.offline = true;
  await like(1);
  assert.deepEqual(state.asked, []);
  assert.equal(waiting(), '1');
  state.offline = false;
  state.owner = 'somebody';
  await toggle.sendUnsentLikes(qc);
  assert.deepEqual(state.asked, []);
  state.owner = 'me';
  await toggle.sendUnsentLikes(qc);
  assert.deepEqual(state.asked, ['+1']);
});

test('old news from the server does not light a heart that was put out here', async () => {
  state.answer = () => 'silence';
  await like(1, false);
  likes.seedLiked(song(1).urn, true);
  assert.equal(isLiked(1), false);
  state.answer = () => 200;
  await toggle.sendUnsentLikes(qc);
  likes.seedLiked(song(1).urn, true);
  assert.equal(isLiked(1), true);
});

test('a like that got through late is still on top of the list', async () => {
  const key = ['me', 'likes', 'tracks', 0];
  const pages = { pages: [{ collection: [song(3)] }], pageParams: [0] };
  state.answer = () => 'silence';
  await like(1);
  qc.setQueryData(key, pages);
  state.answer = () => 200;
  await toggle.sendUnsentLikes(qc);
  const list = qc.getQueryData<typeof pages>(key);
  assert.equal(ids(list?.pages[0].collection ?? []), '1 3');
});
