/** A list that the server has not read from SoundCloud: what stands in for it, and asking again. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { QueryClient, QueryClientContext } from '@tanstack/react-query';
import type { Late } from '../list-sync.ts';
import { accountUrn, app, Refusal, settled as settle, startApp } from './fixtures/app.ts';
import { range, urn } from './fixtures/cloud-playlist.ts';
import { mount } from './fixtures/mount.ts';

type Hooks = typeof import('../hooks.ts');
type Listed = { items: { urn: string }[]; late: Late | null; isLoading: boolean };

const LIST = 'soundcloud:playlists:8';
const anna = accountUrn('anna');

let running: Awaited<ReturnType<typeof startApp>>;
let hooks: Hooks;
let qc: QueryClient;
let mounted: ReturnType<typeof mount>[] = [];
/** What the server has of the list, and how it speaks of it. */
let known: string[] = [];
let sync: Record<string, unknown> | null = null;
/** The page of SoundCloud; an error where it does not open. */
let site: () => unknown = () => [];
let siteAsked: unknown[] = [];

const NEVER_READ = { status: 'refreshing', lastCompletedAt: null };

before(async () => {
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), {
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    }),
  });
  running = await startApp();
  hooks = await running.load<Hooks>('/src/lib/hooks.ts');
});
/** Lists that wait for the server would keep asking it after their test. */
const leave = () => {
  for (const it of mounted) it.leave();
  mounted = [];
  qc?.clear();
};
after(async () => {
  leave();
  await running?.close();
});
beforeEach(async () => {
  leave();
  known = [];
  sync = NEVER_READ;
  siteAsked = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await running.signIn('anna');
  app.answer = ({ path }) => {
    const { pathname, searchParams } = new URL(path, 'https://fixture.invalid');
    if (pathname === '/tracks') {
      const urns = searchParams.get('ids')!.split(',');
      return { collection: urns.map((it) => ({ urn: it })) };
    }
    return { collection: known.map((it) => ({ urn: it })), page: 0, has_more: false, sync };
  };
  app.invoke = async (command, args) => {
    if (!command.startsWith('site_')) return null;
    siteAsked.push([command, args]);
    return site();
  };
});

/** A list on a page; pressing it is pressing "try again". */
async function open(use: () => Listed) {
  const it = mount(
    () => {
      const list = use();
      return { type: 'button', props: { list, disabled: !list.late, onClick: list.late?.ask } };
    },
    {},
    new Map([[QueryClientContext, qc]]),
  );
  mounted.push(it);
  await settled();
  return {
    press: async () => {
      it.press();
      await settled();
    },
    get list() {
      const { items, late, isLoading } = it.button.list as Listed;
      return { urns: items.map((item) => item.urn), late, isLoading };
    },
  };
}
/** React Query tells its news by a timer. */
const settled = () => settle(6);
const songs = () => hooks.usePlaylistTracks(LIST);
const askedServer = () => app.asked.filter(({ path }) => path.includes('/playlists/')).length;

test('the songs of a playlist come from SoundCloud while the server has not read them', async () => {
  known = range(2);
  site = () => range(60).reverse();
  const { list } = await open(songs);
  assert.deepEqual(list.urns, range(60).reverse());
  assert.equal(list.late, null);
  assert.equal(list.isLoading, false);
  assert.deepEqual(siteAsked, [['site_playlist', { playlistUrn: LIST }]]);
});

test('a list that the server has read is not asked for a second time', async () => {
  known = range(2);
  for (const read of [null, { status: 'refreshing', lastCompletedAt: '2026-05-05T12:00:00Z' }]) {
    sync = read;
    qc.clear();
    assert.deepEqual((await open(songs)).list.urns, range(2));
  }
  assert.deepEqual(siteAsked, []);
});

test('a change that SoundCloud has not got yet is not hidden behind its older list', async () => {
  known = range(2);
  sync = { ...NEVER_READ, pendingOperations: 1 };
  const { list } = await open(songs);
  assert.deepEqual(list.urns, range(2));
  assert.ok(list.late);
  assert.deepEqual(siteAsked, []);
});

test('without SoundCloud the list says that it is late, and a press asks both again', async () => {
  known = range(2);
  site = () => Promise.reject('HTTP 404');
  const it = await open(songs);
  assert.deepEqual(it.list.urns, range(2));
  assert.equal(it.list.late?.stopped, false);
  const before = askedServer();
  await it.press();
  assert.ok(askedServer() > before);
  assert.equal(siteAsked.length, 2);
  assert.ok(it.list.late);
  site = () => range(3);
  await it.press();
  assert.deepEqual(it.list.urns, range(3));
  assert.equal(it.list.late, null);
});

test('songs that could not be named do not pass for a shorter playlist', async () => {
  const { answer } = app;
  app.answer = (asked) => {
    if (asked.path.startsWith('/tracks') && asked.path.includes('limit=10')) throw new Refusal(500);
    return answer(asked);
  };
  site = () => range(60);
  const { list } = await open(songs);
  assert.deepEqual(list.urns, []);
  assert.ok(list.late);
});

test('once the app has given up, it says so; a press makes it ask again', async () => {
  known = range(1);
  site = () => Promise.reject('HTTP 404');
  const it = await open(songs);
  const [wait] = qc.getQueryCache().findAll({ queryKey: ['list-wait'], type: 'active' });
  wait.setState({ dataUpdateCount: 29, dataUpdatedAt: Date.now() + 1 });
  await settled();
  assert.equal(it.list.late?.stopped, true);
  await it.press();
  assert.equal(it.list.late?.stopped, false);
});

test('own likes on the own profile come from SoundCloud, those of others do not', async () => {
  site = () => range(3).map((it) => ({ at: null, item: { urn: it } }));
  const own = await open(() => hooks.useUserLikedTracks(anna));
  assert.deepEqual(own.list.urns, range(3));
  assert.equal(own.list.late, null);
  assert.deepEqual(siteAsked, [['site_list', { userUrn: anna, list: 'likes' }]]);
  const other = await open(() => hooks.useUserLikedTracks(accountUrn('boris')));
  assert.deepEqual(other.list.urns, []);
  assert.equal(siteAsked.length, 1);
});

test('own lists are not called late once SoundCloud has given them', async () => {
  site = () => range(3).map((it) => ({ at: null, item: { urn: it } }));
  const likes = await open(() => hooks.useLikedTracks());
  assert.deepEqual([...likes.list.urns].sort(), range(3));
  assert.equal(likes.list.late, null);
  // It does not show the private ones.
  const playlists = await open(() => hooks.useMyPlaylists());
  assert.ok(playlists.list.late);
});

test('a closed profile is not taken for one without likes', async () => {
  site = () => [];
  const { list } = await open(() => hooks.useUserLikedTracks(anna));
  assert.ok(list.late);
});

test('a playlist that SoundCloud is still making is not asked for there', async () => {
  known = [urn(1)];
  const { list } = await open(() => hooks.usePlaylistTracks('new:5f3c'));
  assert.deepEqual(list.urns, [urn(1)]);
  assert.deepEqual(siteAsked, []);
});
