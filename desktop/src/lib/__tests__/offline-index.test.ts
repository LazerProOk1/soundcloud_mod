/** What is kept for the days without a network has to outlive restarts, broken writes and accounts. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, mock } from 'node:test';
import type { Track } from '../../stores/player.ts';
import type { LyricsResult } from '../lyrics.ts';
import { app, settled, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

type Index = typeof import('../offline-index.ts');
const INDEX = 'offline-index.json';
const LYRICS = 'offline-lyrics.json';

const track = (id: number, title = `Song ${id}`) =>
  ({ id, urn: `soundcloud:tracks:${id}`, title, user: { username: 'Somebody' } }) as Track;
const text = (plain: string, more: Partial<LyricsResult> = {}) =>
  ({ synced: null, plain, source: 'lrclib', language: null, ...more }) as LyricsResult;
const ids = (tracks: Track[]) => tracks.map((it) => it.id);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => track(from + i));

let running: Awaited<ReturnType<typeof startApp>>;
let starts = 0;
/** The app started anew: the memory is empty, the disk is as it was left, nothing waits. */
const restart = () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  return running.load<Index>(`/src/lib/offline-index.ts?start=${++starts}`);
};
/** Changes in a row are written together a moment later. */
async function saved() {
  mock.timers.tick(60_000);
  await settled();
}

/** Files that cannot be read or written now: held by another program, or the disk is full. */
const broken = { read: new Set<string>(), write: new Set<string>(), rename: new Set<string>() };
Object.assign(app, { broken });

before(async () => {
  running = await startApp({
    '@tauri-apps/plugin-fs': `export const BaseDirectory={AppData:1};
      const no=(kind,n)=>{if(t.broken[kind].has(n))throw new Error(kind+' refused: '+n)};
      export const exists=async(n)=>t.disk.has(n),mkdir=async()=>{};
      export const readTextFile=async(n)=>{no('read',n);return t.disk.get(n)};
      export const writeTextFile=async(n,text)=>{
        const [name]=n.split('.tmp');
        if(t.broken.write.has(name)){t.disk.set(n,text.slice(0,9));no('write',name)}
        t.disk.set(n,text)};
      export const rename=async(a,b)=>{no('rename',b);t.disk.set(b,t.disk.get(a));t.disk.delete(a)};`,
  });
});
after(async () => {
  mock.timers.reset();
  await running?.close();
});
beforeEach(async () => {
  for (const names of Object.values(broken)) names.clear();
  app.disk.clear();
  await running.signIn('anna');
});

const check = withKnownBugs({});

check('everything that was kept is there after a restart', async () => {
  const first = await restart();
  await first.rememberTracks([track(1)]);
  await first.rememberLikedTracks([track(2), track(3)]);
  await first.rememberFollowingTracks([track(4)]);
  await first.rememberRecentlyPlayed(track(5));
  await first.rememberPlaylist({ urn: 'soundcloud:playlists:1', title: 'Mine' }, [
    track(6),
    track(6),
    track(1),
  ]);
  await first.rememberList('playlists', [{ urn: 'soundcloud:playlists:1' }]);
  await first.rememberLyrics(track(1).urn, text('la la'));
  await saved();
  const again = await restart();
  assert.deepEqual(await again.getOfflineTracksByUrns([track(1).urn, track(404).urn]), [track(1)]);
  assert.deepEqual(ids(await again.getOfflineLikedTracks()), [2, 3]);
  assert.deepEqual(ids(await again.getOfflineFollowingTracks()), [4]);
  assert.deepEqual(ids(await again.getRecentlyPlayed()), [5]);
  const list = await again.getOfflinePlaylist<{ title: string }>('soundcloud:playlists:1');
  assert.deepEqual([list?.playlist.title, ids(list?.tracks ?? [])], ['Mine', [6, 6, 1]]);
  assert.equal(await again.getOfflinePlaylist('soundcloud:playlists:2'), null);
  assert.deepEqual(await again.getOfflineList('playlists'), [{ urn: 'soundcloud:playlists:1' }]);
  assert.equal((await again.getOfflineLyrics(track(1).urn))?.plain, 'la la');
  assert.equal(await again.getOfflineLyrics(track(2).urn), null);
});

check('without any files everything is empty and nothing fails', async () => {
  const index = await restart();
  assert.deepEqual(await index.getOfflineLikedTracks(), []);
  assert.deepEqual(await index.getRecentlyPlayed(), []);
  assert.deepEqual(await index.getOfflineList('playlists'), []);
  assert.equal(await index.getOfflineLyrics(track(1).urn), null);
  await saved();
  assert.equal(app.disk.has(INDEX) || app.disk.has(LYRICS), false);
});

check(
  'parts that an older version did not have, or that are of a wrong kind, are empty',
  async () => {
    app.disk.set(
      INDEX,
      JSON.stringify({ tracksByUrn: { [track(1).urn]: track(1) }, likedUrns: 'x', updatedAt: 5 }),
    );
    const index = await restart();
    assert.deepEqual(await index.getOfflineTracksByUrns([track(1).urn]), [track(1)]);
    assert.deepEqual(await index.getOfflineLikedTracks(), []);
    assert.deepEqual(await index.getRecentlyPlayed(), []);
    assert.equal(await index.getOfflinePlaylist('soundcloud:playlists:1'), null);
  },
);

check('likes of a file that does not say whose they are belong to nobody', async () => {
  const kept = { likedUrns: [track(1).urn], tracksByUrn: { [track(1).urn]: track(1) } };
  app.disk.set(INDEX, JSON.stringify(kept));
  assert.deepEqual(await (await restart()).getOfflineLikedTracks(), []);
});

check('texts that an older version kept in the index move to their own file', async () => {
  const lyricsByUrn = { [track(1).urn]: { lines: null, plain: 'old', source: 'x', cachedAt: 1 } };
  app.disk.set(INDEX, JSON.stringify({ lyricsByUrn }));
  const first = await restart();
  assert.equal((await first.getOfflineLyrics(track(1).urn))?.plain, 'old');
  await first.rememberTracks([track(2)]);
  await saved();
  assert.ok(!app.disk.get(INDEX)?.includes('old'));
  assert.equal((await (await restart()).getOfflineLyrics(track(1).urn))?.plain, 'old');
});

check(
  'one account does not see the lists of another, and has them again when it is back',
  async () => {
    const index = await restart();
    await index.rememberLikedTracks([track(1)]);
    await index.rememberList('playlists', ['of anna']);
    await running.signIn('boris');
    assert.deepEqual(await index.getOfflineLikedTracks(), []);
    assert.deepEqual(await index.getOfflineList('playlists'), []);
    // A change of a list starts from an empty one, not from the list of the other account.
    await index.changeList<string>('playlists', (kept) => [...kept, 'of boris']);
    assert.deepEqual(await index.getOfflineList('playlists'), ['of boris']);
    await running.signIn('anna');
    assert.deepEqual(ids(await index.getOfflineLikedTracks()), [1]);
    assert.deepEqual(await index.getOfflineList('playlists'), []);
    await running.signIn(null);
    assert.deepEqual(await index.getOfflineLikedTracks(), []);
    await index.rememberLikedTracks([track(2)]);
    await index.rememberList('playlists', ['of nobody']);
    await running.signIn('anna');
    assert.deepEqual(ids(await index.getOfflineLikedTracks()), [1]);
    assert.deepEqual(await index.getOfflineList('playlists'), []);
  },
);

check('a list that comes while the account changes is written to neither', async () => {
  const index = await restart();
  // Both wait for the file to be read, and somebody else signs in meanwhile.
  const late = [
    index.rememberLikedTracks([track(1)]),
    index.changeList<string>('playlists', () => ['of anna']),
  ];
  const reading = index.getOfflineLikedTracks();
  const signing = running.signIn('boris');
  await Promise.all([...late, signing]);
  assert.deepEqual(await reading, []);
  assert.deepEqual(await index.getOfflineLikedTracks(), []);
  assert.deepEqual(await index.getOfflineList('playlists'), []);
});

check('songs played lately: the last one first, each once, sixty of them', async () => {
  const index = await restart();
  for (const it of [...range(1, 70), track(20)]) await index.rememberRecentlyPlayed(it);
  const kept = ids(await index.getRecentlyPlayed());
  assert.equal(kept.length, 60);
  assert.deepEqual(kept.slice(0, 3), [20, 70, 69]);
  assert.equal(new Set(kept).size, 60);
});

check('songs of no list go when there are too many, the ones of a list stay', async () => {
  const index = await restart();
  await index.rememberLikedTracks(range(1, 300));
  await index.rememberPlaylist({ urn: 'soundcloud:playlists:1' }, range(301, 800));
  await index.rememberRecentlyPlayed(track(801));
  await index.rememberFollowingTracks([track(802)]);
  await index.rememberTracks(range(1001, 1601));
  await saved();
  const again = await restart();
  const has = async (tracks: Track[]) =>
    (await again.getOfflineTracksByUrns(tracks.map((it) => it.urn))).length;
  assert.equal(await has(range(1, 802)), 802);
  // Six hundred of them may stay: the oldest one has to go.
  assert.equal(await has(range(1001, 1601)), 600);
  assert.equal(await has([track(1001)]), 0);
});

check('a song seen again is kept as it is now, and as a copy of its own', async () => {
  const index = await restart();
  await index.rememberTracks([track(1, 'Old name')]);
  const seen = track(1, 'New name');
  await index.rememberTracks([seen, null as never, {} as never]);
  seen.title = 'Changed later';
  seen.user.username = 'Changed later';
  const [kept] = await index.getOfflineTracksByUrns([seen.urn]);
  assert.deepEqual([kept.title, kept.user.username], ['New name', 'Somebody']);
});

check('five hundred texts are kept, and every one that was chosen by hand', async () => {
  const index = await restart();
  await index.rememberLyrics(track(1).urn, text('chosen', { chosen: true }));
  for (let id = 2; id <= 502; id++) {
    mock.timers.tick(1);
    await index.rememberLyrics(track(id).urn, text(`text ${id}`));
  }
  const plain = async (id: number) => (await index.getOfflineLyrics(track(id).urn))?.plain;
  assert.deepEqual([await plain(1), await plain(2)], ['chosen', undefined]);
  assert.deepEqual([await plain(3), await plain(502)], ['text 3', 'text 502']);
});

check('a text keeps all that is known about it; an empty one is not kept', async () => {
  const index = await restart();
  const full = {
    synced: [{ time: 1, text: 'la' }],
    plain: 'la',
    source: 'lrclib',
    language: null,
    duration: 200,
    fit: { offset: 1 },
    hearing: 3,
    voice: { lines: [] },
    chosen: true,
    askedAt: 7,
    search: 2,
    wordless: false,
  } as unknown as LyricsResult;
  await index.rememberLyrics(track(1).urn, full);
  await index.rememberLyrics(track(2).urn, text('', { synced: [] }));
  await index.rememberLyrics(track(3).urn, text('', { wordless: true }));
  await index.noteLyrics(track(1).urn, { hearing: 4 });
  await index.noteLyrics(track(9).urn, { hearing: 4 });
  await saved();
  const again = await restart();
  assert.deepEqual(await again.getOfflineLyrics(track(1).urn), { ...full, hearing: 4 });
  assert.equal(await again.getOfflineLyrics(track(2).urn), null);
  assert.equal((await again.getOfflineLyrics(track(3).urn))?.wordless, true);
  assert.equal(await again.getOfflineLyrics(track(9).urn), null);
  await again.forgetLyrics(track(1).urn);
  await saved();
  assert.equal(await (await restart()).getOfflineLyrics(track(1).urn), null);
});

check('changes in a row are written once', async () => {
  const index = await restart();
  let writes = 0;
  const { set } = app.disk;
  app.disk.set = function (name, value) {
    if (name === INDEX) writes++;
    return set.call(this, name, value);
  };
  for (const it of range(1, 20)) await index.rememberTracks([it]);
  await saved();
  app.disk.set = set;
  assert.equal(writes, 1);
});

for (const step of ['write', 'rename'] as const)
  check(`a ${step} that breaks off leaves the old files whole`, async () => {
    const first = await restart();
    await first.rememberLikedTracks([track(1)]);
    await first.rememberLyrics(track(1).urn, text('la la'));
    await saved();
    const before = [app.disk.get(INDEX), app.disk.get(LYRICS)];
    broken[step].add(INDEX).add(LYRICS);
    await first.rememberLikedTracks([track(1), track(2)]);
    await first.rememberLyrics(track(2).urn, text('mm'));
    await saved();
    assert.deepEqual([app.disk.get(INDEX), app.disk.get(LYRICS)], before);
    // The next save goes as if nothing had been, over what the broken one has left.
    broken[step].clear();
    await first.rememberLikedTracks([track(3)]);
    await saved();
    assert.deepEqual(ids(await (await restart()).getOfflineLikedTracks()), [3]);
  });

check('texts that did not fit on the disk are written with the next save', async () => {
  const index = await restart();
  broken.write.add(LYRICS);
  await index.rememberLyrics(track(1).urn, text('la la'));
  await saved();
  broken.write.clear();
  await index.rememberTracks([track(2)]);
  await saved();
  assert.equal((await (await restart()).getOfflineLyrics(track(1).urn))?.plain, 'la la');
});

for (const [what, file] of [
  ['an index that could not be read once is not written over', INDEX],
  ['texts that could not be read once are not written over', LYRICS],
])
  check(what, async () => {
    const first = await restart();
    await first.rememberLikedTracks([track(1)]);
    await first.rememberLyrics(track(1).urn, text('la la'));
    await saved();
    // Another program holds the file for a moment, as a virus scanner does.
    broken.read.add(file);
    const second = await restart();
    await second.rememberTracks([track(2)]);
    await second.rememberLyrics(track(2).urn, text('mm'));
    await saved();
    broken.read.clear();
    const third = await restart();
    assert.deepEqual(ids(await third.getOfflineLikedTracks()), [1]);
    assert.equal((await third.getOfflineLyrics(track(1).urn))?.plain, 'la la');
  });

check('a file that opens again is there at once, and is saved again', async () => {
  const first = await restart();
  await first.rememberLikedTracks([track(1)]);
  await first.rememberLyrics(track(1).urn, text('la la'));
  await saved();
  const second = await restart();
  broken.read.add(LYRICS);
  // The lists have a file of their own, and that one opens.
  assert.deepEqual(ids(await second.getOfflineLikedTracks()), [1]);
  assert.equal(await second.getOfflineLyrics(track(1).urn), null);
  broken.read.clear();
  assert.equal((await second.getOfflineLyrics(track(1).urn))?.plain, 'la la');
  await second.rememberLikedTracks([track(1), track(2)]);
  await saved();
  const third = await restart();
  assert.deepEqual(ids(await third.getOfflineLikedTracks()), [1, 2]);
  assert.equal((await third.getOfflineLyrics(track(1).urn))?.plain, 'la la');
});

check('a broken index does not cost the texts, which have a file of their own', async () => {
  const first = await restart();
  await first.rememberLyrics(track(1).urn, text('la la', { chosen: true }));
  await first.rememberTracks([track(1)]);
  await saved();
  app.disk.set(INDEX, '{"likedUrns": [');
  const second = await restart();
  await second.rememberLyrics(track(2).urn, text('mm'));
  await saved();
  assert.equal((await (await restart()).getOfflineLyrics(track(1).urn))?.plain, 'la la');
});

check.done();
