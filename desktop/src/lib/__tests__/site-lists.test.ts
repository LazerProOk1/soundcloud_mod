/** The lists of an open profile, read past the server, and what the app has removed from them. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, mock, test } from 'node:test';
import { accountUrn, app, later, settled, startApp } from './fixtures/app.ts';

type Lists = typeof import('../site-lists.ts');
const anna = accountUrn('anna');
const names = (items: { urn: string }[]) => items.map((item) => item.urn).join('');
const DAY = Date.parse('2026-05-05T12:00:00Z');
const MINUTE = 60_000;

/** The page of the site: every item with the minute it got into the list. */
let page: { at: string | null; item: { urn: string } }[] = [];
const show = (items: Record<string, number | null>) => {
  page = Object.entries(items).map(([urn, minute]) => ({
    at: minute === null ? null : new Date(DAY + minute * MINUTE).toISOString(),
    item: { urn },
  }));
};

let running: Awaited<ReturnType<typeof startApp>>;
let lists: Lists;
let status: typeof import('../../stores/app-status.ts').useAppStatusStore;
let starts = 0;
let read = 0;

before(async () => {
  running = await startApp();
  ({ useAppStatusStore: status } = await running.load<typeof import('../../stores/app-status.ts')>(
    '/src/stores/app-status.ts',
  ));
});
after(async () => {
  mock.timers.reset();
  await running?.close();
});
beforeEach(async () => {
  mock.timers.reset();
  await running.signIn('anna');
  mock.timers.enable({ apis: ['Date'], now: DAY });
  read = 0;
  app.invoke = async (command, args) => {
    assert.equal(command, 'site_list');
    assert.ok(args?.userUrn && args.list);
    read++;
    return page;
  };
  lists = await running.load<Lists>(`/src/lib/site-lists.ts?start=${++starts}`);
  for (const list of ['likes', 'playlists', 'liked-playlists', 'followings'] as const)
    for (const urn of 'abc') lists.noteTakenBack(list, urn, false);
  await lists.noteReached(['a', 'b', 'c'], false);
  await settled();
});

test('what was removed in the app does not come back while the site still has it', async () => {
  show({ a: -5, b: -5, c: null });
  lists.noteTakenBack('followings', 'b', true);
  lists.noteTakenBack('followings', 'c', true);
  await settled();
  assert.equal(names(await lists.readSiteList('followings', anna)), 'a');
  // The other lists do not know of it.
  assert.equal(names(await lists.readSiteList('playlists', anna)), 'abc');
});

test('what was removed and then put back is shown at once', async () => {
  show({ a: -5 });
  lists.noteTakenBack('likes', 'a', true);
  lists.noteTakenBack('likes', 'a', false);
  await settled();
  assert.equal(names(await lists.readSiteList('likes', anna)), 'a');
  // Or it was put back on the site, a minute after the removal.
  lists.noteTakenBack('likes', 'a', true);
  show({ a: 1 });
  await settled();
  assert.equal(names(await lists.readSiteList('likes', anna)), 'a');
});

test('a removal the site has heard of is forgotten, others wait on', async () => {
  show({ a: -5, b: -5 });
  lists.noteTakenBack('likes', 'a', true, 'https://site.invalid/a');
  lists.noteTakenBack('likes', 'b', true);
  await settled();
  show({ b: -5 });
  assert.equal(names(await lists.readSiteList('likes', anna)), '');
  await settled();
  assert.deepEqual(await lists.likesTakenBack(), [{ urn: 'b', at: DAY, address: undefined }]);
});

test('a song removed twice waits once, from the later time', async () => {
  lists.noteTakenBack('likes', 'a', true);
  mock.timers.tick(5 * MINUTE);
  lists.noteTakenBack('likes', 'a', true);
  await settled();
  assert.deepEqual(
    (await lists.likesTakenBack()).map(({ urn, at }) => [urn, at]),
    [['a', DAY + 5 * MINUTE]],
  );
});

test('lists are read at most once a minute, likes every time', async () => {
  show({ a: -5 });
  await Promise.all([lists.readSiteList('playlists', anna), lists.readSiteList('playlists', anna)]);
  assert.equal(read, 1);
  // A removal inside of this minute is seen without asking the site again.
  lists.noteTakenBack('playlists', 'a', true);
  await settled();
  assert.equal(names(await lists.readSiteList('playlists', anna)), '');
  assert.equal(read, 1);
  await lists.readSiteList('followings', anna);
  assert.equal(read, 2);
  mock.timers.tick(MINUTE);
  await lists.readSiteList('playlists', anna);
  assert.equal(read, 3);
  await lists.readSiteList('likes', anna);
  await lists.readSiteList('likes', anna);
  assert.equal(read, 5);
});

test('a site that did not open is asked again at once', async () => {
  show({ a: -5 });
  const answer = app.invoke;
  app.invoke = async () => {
    throw new Error('closed');
  };
  await assert.rejects(lists.readSiteList('playlists', anna));
  app.invoke = answer;
  assert.equal(names(await lists.readSiteList('playlists', anna)), 'a');
});

test('the list of one account is not given to another', async () => {
  show({ a: -5 });
  const gate = later<typeof page>();
  app.invoke = () => gate.promise;
  const reading = assert.rejects(lists.readSiteList('likes', anna));
  await settled();
  await running.signIn('boris');
  gate.resolve(page);
  await reading;
  assert.deepEqual(await lists.likesReached(), []);
  await running.signIn('anna');
  assert.deepEqual(await lists.likesReached(), []);
});

test('nothing is asked for in the offline mode', async () => {
  status.setState({ offlineBypass: true });
  await assert.rejects(lists.readSiteList('likes', anna));
  status.setState({ offlineBypass: false });
  assert.equal(read, 0);
});

test('likes that SoundCloud has got are remembered, each once', async () => {
  show({ a: -5, b: -5 });
  await lists.readSiteList('likes', anna);
  await lists.noteReached(['b', 'c']);
  assert.deepEqual((await lists.likesReached()).sort(), ['a', 'b', 'c']);
  await lists.noteReached(['b', 'x'], false);
  assert.deepEqual((await lists.likesReached()).sort(), ['a', 'c']);
  // The other lists say nothing about likes.
  await lists.readSiteList('followings', anna);
  assert.deepEqual((await lists.likesReached()).sort(), ['a', 'c']);
});

test('a playlist that is still being made does not stay on the device', async () => {
  const kept = lists.keptList<{ urn: string }>('playlists');
  kept.write([{ urn: 'new:5f3c' }, { urn: 'b' }], []);
  await settled();
  assert.deepEqual((await kept.read()).items, [{ urn: 'b' }]);
});

test('the copy on the device is given without what was removed since', async () => {
  const kept = lists.keptList<{ urn: string }>('playlists');
  kept.write([{ urn: 'a' }, { urn: 'b' }], ['b']);
  lists.noteTakenBack('playlists', 'a', true);
  await settled();
  assert.deepEqual(await kept.read(), { items: [{ urn: 'b' }], onlySite: ['b'] });
  await running.signIn('boris');
  assert.deepEqual(await kept.read(), { items: [], onlySite: [] });
});
