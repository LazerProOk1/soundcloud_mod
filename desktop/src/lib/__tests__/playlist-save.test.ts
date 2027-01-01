/** "Save" in the editor of a playlist: a draft goes to SoundCloud part by part and may stop midway. */
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import type { PlaylistDraft } from '../playlist-list.ts';
import { type Asked, app, later, Refusal, settled, startApp } from './fixtures/app.ts';
import { cloud, LIST, range, urn } from './fixtures/cloud-playlist.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

let running: Awaited<ReturnType<typeof startApp>>;
let saving: typeof import('../playlist-save.ts');
let drafts: typeof import('../../stores/playlist-draft.ts').usePlaylistDraftStore;

before(async () => {
  running = await startApp();
  saving = await running.load('/src/lib/playlist-save.ts');
  ({ usePlaylistDraftStore: drafts } = await running.load<
    typeof import('../../stores/playlist-draft.ts')
  >('/src/stores/playlist-draft.ts'));
});
after(async () => {
  await running?.close();
});
beforeEach(async () => {
  await running.signIn('anna');
  cloud.reset();
  cloud.tracks = range(5);
  app.answer = cloud.answer;
  drafts.setState({ open: {} });
  const { edit, start } = drafts.getState();
  edit(LIST);
  start(LIST, MINE, true);
});

const places = (...ids: number[]) =>
  ids.map((id) => ({ id: `${urn(id)}#0`, track: { id, urn: urn(id) } })) as PlaylistDraft['places'];
const MINE: PlaylistDraft = {
  title: 'Mine',
  description: '',
  sharing: 'private',
  cover: null,
  places: places(1, 2, 3, 4, 5),
};
const open = () => drafts.getState().open[LIST];
const change = (patch: Partial<PlaylistDraft>) => drafts.getState().change(LIST, patch);
/** The way the page does it: every part that went through is taken off the draft. */
const save = () => {
  const { from, now } = open() as { from: PlaylistDraft; now: PlaylistDraft };
  return saving.savePlaylist(LIST, from, now, (part) => drafts.getState().settle(LIST, part));
};
const ids = () => cloud.tracks.map((it) => Number(it.split(':')[2]));
const isWrite = (asked: Asked, part: string) =>
  asked.method === 'PUT' && decodeURIComponent(asked.path) === `/playlists/${LIST}${part}`;
const isOrder = (asked: Asked) =>
  isWrite(asked, '') && 'tracks' in (asked.body as { playlist: object }).playlist;

const EVERYTHING: Partial<PlaylistDraft> = {
  title: 'New',
  description: 'About',
  sharing: 'public',
  cover: 'data:image/jpeg;base64,AAAA',
  places: places(5, 1, 2, 6),
};

const check = withKnownBugs({});

check('a draft without changes sends nothing', async () => {
  await save();
  change({ title: 'New' });
  change({ title: 'Mine', places: places(1, 2, 3, 4, 5) });
  await save();
  assert.deepEqual(app.asked, []);
});

check('only what was changed is sent', async () => {
  const cases: [Partial<PlaylistDraft>, string[]][] = [
    [{ title: 'New' }, ['']],
    [{ description: 'About' }, ['']],
    [{ title: 'Newer', description: 'About it' }, ['']],
    [{ sharing: 'public' }, ['/sharing']],
    [{ cover: 'data:1' }, ['/artwork']],
    [{ places: places(1, 2) }, ['']],
  ];
  for (const [patch, parts] of cases) {
    app.asked = [];
    change(patch);
    await save();
    assert.deepEqual(
      app.writes(),
      parts.map((part) => `PUT /playlists/${LIST}${part}`),
      JSON.stringify(Object.keys(patch)),
    );
    // Saved, it has nothing more to send.
    app.asked = [];
    await save();
    assert.deepEqual(app.asked, []);
  }
  // A new name does not name the tracks, and the other way round.
  assert.equal(cloud.about.title, 'Newer');
  assert.deepEqual(ids(), [1, 2]);
});

check('everything at once arrives as it is on the screen', async () => {
  change(EVERYTHING);
  await save();
  assert.deepEqual(ids(), [5, 1, 2, 6]);
  assert.deepEqual(cloud.about, {
    title: 'New',
    description: 'About',
    sharing: 'public',
    image_data: EVERYTHING.cover,
  });
  assert.deepEqual(open().from, { ...EVERYTHING, cover: null });
  assert.deepEqual(open().now, open().from);
});

const PARTS = {
  order: isOrder,
  words: (asked: Asked) => isWrite(asked, '') && !isOrder(asked),
  sharing: (asked: Asked) => isWrite(asked, '/sharing'),
  cover: (asked: Asked) => isWrite(asked, '/artwork'),
};
const NAMES = Object.keys(PARTS) as (keyof typeof PARTS)[];
const sent = () =>
  app.asked.flatMap((asked) => NAMES.filter((name) => PARTS[name](asked))) as string[];

for (const [at, name] of NAMES.entries())
  check(`when the ${name} cannot be written, only the rest is sent again`, async () => {
    for (const failure of [new Refusal(422), new Refusal(500), new Error('Timeout')]) {
      cloud.reset();
      cloud.tracks = range(5);
      drafts.setState({ open: {} });
      drafts.getState().edit(LIST);
      drafts.getState().start(LIST, {
        title: 'Mine',
        description: '',
        sharing: 'private',
        cover: null,
        places: places(1, 2, 3, 4, 5),
      });
      change(EVERYTHING);
      cloud.meanwhile = (asked) => {
        if (PARTS[name](asked)) throw failure;
      };
      app.asked = [];
      await assert.rejects(save());
      assert.deepEqual([...new Set(sent())], NAMES.slice(0, at + 1));
      // The draft is still what the listener made.
      assert.deepEqual(open().now, EVERYTHING);
      cloud.meanwhile = () => undefined;
      app.asked = [];
      await save();
      assert.deepEqual(sent(), NAMES.slice(at));
      assert.deepEqual(ids(), [5, 1, 2, 6]);
      assert.equal(cloud.about.image_data, EVERYTHING.cover);
    }
  });

check(
  'a song added elsewhere while the draft was open stays, one removed there is gone',
  async () => {
    change({ places: places(3, 2, 1, 5) });
    cloud.tracks = [1, 2, 3, 4, 7].map(urn);
    await save();
    assert.deepEqual(new Set(ids()), new Set([3, 2, 1, 7]));
    assert.deepEqual(
      ids().filter((id) => id !== 7),
      [3, 2, 1],
    );
  },
);

check('a list the server has not read to the end is not cut', async () => {
  cloud.known = 3;
  change({ places: places(2, 1, 3) });
  await assert.rejects(save(), { reason: 'unverified' });
  assert.deepEqual(ids(), [1, 2, 3, 4, 5]);
  assert.deepEqual(app.writes(), []);
});

check('what is typed while the draft is being saved is sent with the next save', async () => {
  change({ title: 'New' });
  const gate = later();
  cloud.meanwhile = (asked) => (asked.method === 'PUT' ? gate.promise : undefined);
  const first = save();
  await settled();
  change({ title: 'Newer', places: places(1, 2) });
  gate.resolve(undefined);
  await first;
  assert.equal(cloud.about.title, 'New');
  assert.equal(open().now?.title, 'Newer');
  await save();
  assert.equal(cloud.about.title, 'Newer');
  assert.deepEqual(ids(), [1, 2]);
});

check('a new name is saved before the songs are known, and the songs stay', async () => {
  const { edit, start, close } = drafts.getState();
  close(LIST);
  edit(LIST);
  start(LIST, { ...MINE, places: [] }, false);
  change({ title: 'New' });
  await save();
  assert.equal(cloud.about.title, 'New');
  assert.deepEqual(ids(), [1, 2, 3, 4, 5]);
  assert.equal(app.asked.length, 1);
});

check('songs that come later are not a change, and do not take away what was typed', async () => {
  const { edit, start, close, undo } = drafts.getState();
  close(LIST);
  edit(LIST);
  start(LIST, { ...MINE, title: 'Old', places: [] }, false);
  change({ title: 'New' });
  start(LIST, MINE, true);
  const { from, now, songs } = open();
  assert.ok(songs);
  assert.equal(now?.title, 'New');
  assert.equal(now?.places, from?.places);
  assert.equal(from?.places.length, 5);
  undo(LIST);
  assert.equal(open().now?.places.length, 5);
  // Once the songs are in, a list that is read anew does not touch the draft.
  change({ places: places(1) });
  start(LIST, MINE, true);
  assert.equal(open().now?.places.length, 1);
});

check('a failure is told in words that fit it', async () => {
  const { PlaylistAppendError } = await running.load<typeof import('../playlist-append.ts')>(
    '/src/lib/playlist-append.ts',
  );
  assert.equal(saving.saveFailure(new PlaylistAppendError('capacity')), 'playlist.appendFull');
  assert.equal(
    saving.saveFailure(new PlaylistAppendError('unverified')),
    'playlist.appendUnverified',
  );
  // Whether it was written is not known: nothing may be promised.
  assert.equal(saving.saveFailure(new Error('Timeout')), 'playlist.saveUnconfirmed');
});

check.done();
