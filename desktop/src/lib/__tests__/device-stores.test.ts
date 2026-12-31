/** What is kept on this device only: nobody else could give it back. */
import assert from 'node:assert/strict';
import { after, before, mock } from 'node:test';
import type { ImportJob } from '../../stores/imports.ts';
import type { Track } from '../../stores/player.ts';
import { startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

let running: Awaited<ReturnType<typeof startApp>>;
let imports: typeof import('../../stores/imports.ts');
let library: typeof import('../../stores/library-local.ts');
let drafts: typeof import('../../stores/playlist-draft.ts').usePlaylistDraftStore;
before(async () => {
  running = await startApp();
  imports = await running.load('/src/stores/imports.ts');
  library = await running.load('/src/stores/library-local.ts');
  ({ usePlaylistDraftStore: drafts } = await running.load<
    typeof import('../../stores/playlist-draft.ts')
  >('/src/stores/playlist-draft.ts'));
});
after(async () => {
  await running?.close();
});

const track = (id: number) =>
  ({ id, urn: `soundcloud:tracks:${id}`, title: `Song ${id}`, user: { username: 'x' } }) as Track;
const row = (artist: string, title: string, urn?: string) => ({ artist, title, urn, duration: 0 });
const job = (id: string) => imports.useImportsStore.getState().jobs.find((it) => it.id === id);

const check = withKnownBugs({
  'the id of an import is the millisecond it was added in': [
    'two imports added at the same moment do not share anything',
  ],
  'add() cuts spaces at the ends of "artist|title" only, not between the two': [
    'spaces around a name do not make another song of it',
  ],
});

check('a song listed twice in the source is imported once', () => {
  const { add } = imports.useImportsStore.getState();
  const id = add('List', [
    row('Artist', 'Song'),
    row('ARTIST', 'song '),
    row('Artist', 'Song  '),
    row('Other', 'Song'),
    row('Artist', 'Song', 'soundcloud:tracks:1'),
    row('Artist', 'Another name', 'soundcloud:tracks:1'),
  ]);
  const rows = job(id)?.rows ?? [];
  assert.deepEqual(
    rows.map((it) => [it.key, it.artist, it.urn, it.state]),
    [
      [0, 'Artist', undefined, 'pending'],
      [1, 'Other', undefined, 'pending'],
      [2, 'Artist', 'soundcloud:tracks:1', 'pending'],
    ],
  );
});

check('spaces around a name do not make another song of it', () => {
  const { add } = imports.useImportsStore.getState();
  const id = add('Spaces', [row('Artist', 'Song'), row('Artist ', 'Song'), row('Artist', ' Song')]);
  assert.equal(job(id)?.rows.length, 1);
});

check('two imports added at the same moment do not share anything', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  try {
    const { add, remove } = imports.useImportsStore.getState();
    const [one, two] = [add('One', [row('a', 'b')]), add('Two', [row('c', 'd')])];
    remove(one);
    assert.equal(job(two)?.title, 'Two');
  } finally {
    mock.timers.reset();
  }
});

check('a row is changed by its key, also after another one was removed', () => {
  const store = imports.useImportsStore.getState();
  const id = store.add('Rows', [row('a', '1'), row('a', '2'), row('a', '3')]);
  store.removeRow(id, 0);
  store.setRow(id, 2, { state: 'found', track: { ...track(3), description: 'long' } });
  store.setRow(id, 1, { state: 'missing' });
  assert.deepEqual(
    job(id)?.rows.map((it) => [it.title, it.state, it.track?.urn, it.track?.description]),
    [
      ['2', 'missing', undefined, undefined],
      ['3', 'found', 'soundcloud:tracks:3', undefined],
    ],
  );
  assert.deepEqual(imports.importCounts(job(id) as ImportJob), { found: 1, done: 2, total: 2 });
  store.requeueMissing(id);
  assert.deepEqual(imports.importCounts(job(id) as ImportJob), { found: 1, done: 1, total: 2 });
  // An import that is gone is not brought back by a late answer.
  store.remove(id);
  store.setRow(id, 1, { state: 'missing' });
  store.update(id, { status: 'done' });
  assert.equal(job(id), undefined);
});

check('a dislike is kept once and at the top; the oldest of two thousand goes', () => {
  const { rememberDislike } = library.useLibraryLocalStore.getState();
  const kept = () => library.useLibraryLocalStore.getState().disliked;
  for (let id = 1; id <= 2001; id++) rememberDislike(track(id), true);
  assert.equal(kept().length, 2000);
  assert.equal(kept().at(-1)?.urn, track(2).urn);
  rememberDislike(track(50), true);
  assert.equal(kept()[0].urn, track(50).urn);
  assert.equal(kept().filter((it) => it.urn === track(50).urn).length, 1);
  rememberDislike(track(50), false);
  rememberDislike(track(50), false);
  assert.equal(kept().length, 1999);
});

check(
  'songs moved to the top and to the bottom of the likes stand there, the rest is as it was',
  () => {
    const store = library.useLibraryLocalStore.getState();
    const order = (tracks: Track[]) => {
      const { likesTop, likesBottom } = library.useLibraryLocalStore.getState();
      return library.orderLikes(tracks, likesTop, likesBottom).map((it) => it.id);
    };
    const five = [1, 2, 3, 4, 5].map(track);
    assert.deepEqual(order(five), [1, 2, 3, 4, 5]);
    store.moveLiked(track(4).urn, 'top');
    store.moveLiked(track(5).urn, 'top');
    store.moveLiked(track(1).urn, 'bottom');
    store.moveLiked(track(2).urn, 'bottom');
    assert.deepEqual(order(five), [5, 4, 3, 1, 2]);
    // From one end to the other: it does not stand at both.
    store.moveLiked(track(5).urn, 'bottom');
    store.moveLiked(track(1).urn, 'top');
    assert.deepEqual(order(five), [1, 4, 3, 2, 5]);
    // A new like comes in front of the ones without a place, and an unliked one leaves no hole.
    assert.deepEqual(order([track(9), ...five.slice(1)]), [4, 9, 3, 2, 5]);
    assert.deepEqual(order([]), []);
    assert.deepEqual(
      five.map((it) => it.id),
      [1, 2, 3, 4, 5],
    );
    store.resetLikesOrder();
    assert.deepEqual(order(five), [1, 2, 3, 4, 5]);
  },
);

const LIST = 'soundcloud:playlists:1';
const places = (...ids: number[]) =>
  ids.map((id) => ({ id: `${track(id).urn}#0`, track: track(id) }));
const start = () => {
  const { close, edit, start } = drafts.getState();
  close(LIST);
  edit(LIST);
  start(LIST, {
    title: 'Mine',
    description: '',
    sharing: 'private',
    cover: null,
    places: places(1, 2, 3),
  } as never);
};
const draft = () => drafts.getState().open[LIST];

check('a draft: a word is one step back, and every other change its own', () => {
  start();
  const { change, undo } = drafts.getState();
  for (const title of ['M', 'My', 'My list']) change(LIST, { title }, 'title');
  change(LIST, { places: places(2, 3) });
  change(LIST, { places: places(3) });
  change(LIST, { title: 'Other' }, 'title');
  undo(LIST);
  assert.equal(draft().now?.title, 'My list');
  undo(LIST);
  assert.equal(draft().now?.places.length, 2);
  undo(LIST);
  undo(LIST);
  assert.equal(draft().now?.title, 'Mine');
  undo(LIST);
  assert.deepEqual(draft().now, draft().from);
});

check('a draft that is opened a second time goes on, with what it had', () => {
  start();
  const { change, edit, start: begin } = drafts.getState();
  change(LIST, { title: 'New' });
  edit(LIST);
  begin(LIST, { ...draft().from, title: 'Read again' } as never);
  assert.equal(draft().now?.title, 'New');
  assert.equal(draft().from?.title, 'Mine');
});

check('what is changed while the draft is being saved is not lost', () => {
  start();
  const { change, settle, undo } = drafts.getState();
  change(LIST, { title: 'New', cover: 'data:1' as never });
  // The save has begun with "New"; the listener goes on.
  change(LIST, { description: 'Written later' }, 'description');
  settle(LIST, { title: 'New' });
  settle(LIST, { cover: null });
  assert.equal(draft().now?.description, 'Written later');
  assert.equal(draft().from?.title, 'New');
  assert.equal(draft().now?.cover, null);
  // What SoundCloud has got is not taken back by a step back.
  undo(LIST);
  assert.equal(draft().now?.title, 'New');
});

check('a draft that is closed is not brought back by a late answer', () => {
  start();
  const { change, close, settle } = drafts.getState();
  close(LIST);
  settle(LIST, { title: 'New' });
  change(LIST, { title: 'New' });
  assert.equal(draft(), undefined);
});

check.done();
