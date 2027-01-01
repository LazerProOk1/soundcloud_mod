import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import type { Track } from '../../stores/player.ts';
import { type Asked, app, later, Refusal, settled, startApp } from './fixtures/app.ts';

type App = Awaited<ReturnType<typeof startApp>>;
let running: App;
let dislikes: typeof import('../dislikes.ts');
let local: typeof import('../../stores/library-local.ts').useLibraryLocalStore;
const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

let last = 0;
/** A song that no other test has touched. */
const newSong = () => {
  const id = ++last;
  return { urn: `soundcloud:tracks:${id}`, title: `Song ${id}`, user: { username: 'A' } } as Track;
};

before(async () => {
  running = await startApp();
  dislikes = await running.load('/src/lib/dislikes.ts');
  ({ useLibraryLocalStore: local } = await running.load<
    typeof import('../../stores/library-local.ts')
  >('/src/stores/library-local.ts'));
});
after(async () => {
  qc.clear();
  await running?.close();
});
beforeEach(async () => {
  app.answer = () => ({});
  app.toasts = [];
  local.setState({ disliked: [] });
  await running.signIn('anna');
});

const isDisliked = (song: Track) => dislikes.isUrnDisliked(song.urn);
const isKept = (song: Track) => local.getState().disliked.some((it) => it.urn === song.urn);
const toggle = (song: Track, on: boolean) => dislikes.toggleDislike(qc, song, on);

test('a dislike shows at once and goes to the server with the song', async () => {
  const song = newSong();
  const reply = later();
  app.answer = () => reply.promise;
  const done = toggle(song, true);
  assert.ok(isDisliked(song) && isKept(song), 'before the answer');
  reply.resolve({});
  await done;
  assert.ok(isDisliked(song) && isKept(song), 'after the answer');
  assert.deepEqual(app.writes(), [`POST /dislikes/${song.urn}`]);
  assert.equal((app.asked.find((it) => it.path !== '/events')?.body as Track).urn, song.urn);

  await toggle(song, false);
  assert.ok(!isDisliked(song) && !isKept(song));
  assert.equal(app.writes()[1], `DELETE /dislikes/${song.urn}`);
});

for (const [name, failure] of [
  ['refused by the server', () => new Refusal(400)],
  ['answered with an error of the server', () => new Refusal(500)],
  ['lost with the connection', () => new Error('offline')],
] as const)
  test(`a change ${name} is undone everywhere`, async () => {
    const song = newSong();
    app.answer = () => {
      throw failure();
    };
    await toggle(song, true);
    assert.ok(!isDisliked(song) && !isKept(song), 'a dislike');

    app.answer = () => ({});
    await toggle(song, true);
    app.answer = () => {
      throw failure();
    };
    await toggle(song, false);
    assert.ok(isDisliked(song) && isKept(song), 'a dislike taken back');
  });

test('the last of quick clicks wins when all of them get through', async () => {
  const song = newSong();
  const replies = [later(), later(), later()];
  let n = 0;
  app.answer = () => replies[n++].promise;
  const clicks = [toggle(song, true), toggle(song, false), toggle(song, true)];
  // The answers come in the wrong order.
  for (const i of [2, 0, 1]) {
    replies[i].resolve({});
    await settled();
  }
  await Promise.all(clicks);
  assert.ok(isDisliked(song) && isKept(song));
});

test('an old click that fails late does not undo a newer one', async () => {
  const song = newSong();
  const first = later();
  let n = 0;
  app.answer = () => (n++ === 0 ? first.promise : {});
  const slow = toggle(song, true);
  await toggle(song, false);
  await toggle(song, true);
  first.reject(new Error('Timeout'));
  await slow;
  // The server has taken the third click.
  assert.ok(isDisliked(song) && isKept(song));
});

test('of quick clicks the server hears one at a time, and the last one in any case', async () => {
  const song = newSong();
  const first = later();
  app.answer = () => first.promise;
  const slow = toggle(song, true);
  await toggle(song, false);
  assert.deepEqual(app.writes(), [`POST /dislikes/${song.urn}`]);
  // The dislike may have got there, although nobody has said so.
  app.answer = () => ({});
  first.reject(new Error('Timeout'));
  await slow;
  assert.deepEqual(app.writes(), [`POST /dislikes/${song.urn}`, `DELETE /dislikes/${song.urn}`]);
  assert.ok(!isDisliked(song) && !isKept(song));

  // Both fail: it is as it was before them.
  app.answer = () => {
    throw new Refusal(500);
  };
  const both = toggle(song, true);
  await toggle(song, false);
  await both;
  assert.ok(!isDisliked(song) && !isKept(song));
});

test('a change on its way when the account changes says nothing about the next account', async () => {
  const song = newSong();
  await toggle(song, true);
  const reply = later();
  app.answer = () => reply.promise;
  const takenBack = toggle(song, false);
  await running.signIn('boris');
  // Whether the lists are emptied for the new account is another question.
  dislikes.setDislikedUrn(song.urn, false);
  reply.resolve({});
  await takenBack;
  assert.ok(!isDisliked(song), 'Boris has never disliked it');
});

test('a status that is asked for twice at once is one request, and it is remembered', async () => {
  const song = newSong();
  const reply = later();
  app.answer = () => reply.promise;
  const both = [dislikes.fetchDislikeStatus(song.urn), dislikes.fetchDislikeStatus(song.urn)];
  reply.resolve({ disliked: true });
  assert.deepEqual(await Promise.all(both), [true, true]);
  assert.equal(app.asked.length, 1);
  assert.equal(await dislikes.fetchDislikeStatus(song.urn), true);
  assert.equal(app.asked.length, 1);
  assert.ok(isDisliked(song));
});

test('a status without an answer is no dislike, and it is asked for again', async () => {
  const song = newSong();
  app.answer = () => {
    throw new Refusal(500);
  };
  assert.equal(await dislikes.fetchDislikeStatus(song.urn), false);
  app.answer = () => ({ disliked: true });
  assert.equal(await dislikes.fetchDislikeStatus(song.urn), true);
});

test('a status of the old account does not get to the new one', async () => {
  const song = newSong();
  const reply = later();
  app.answer = () => reply.promise;
  const status = dislikes.fetchDislikeStatus(song.urn);
  await running.signIn('boris');
  reply.resolve({ disliked: true });
  assert.equal(await status, false);
  assert.ok(!isDisliked(song));
});

test('a status asked for before a dislike was taken back does not bring it back', async () => {
  const song = newSong();
  const status = later();
  app.answer = ({ method }: Asked) => (method === 'GET' ? status.promise : {});
  const asked = dislikes.fetchDislikeStatus(song.urn);
  await toggle(song, true);
  await toggle(song, false);
  status.resolve({ disliked: true });
  await asked;
  assert.ok(!isDisliked(song));
});

test('a whole list asked for before a dislike was taken back does not bring it back', async () => {
  const [pressed, other] = [newSong(), newSong()];
  // The list is read once for an account.
  await running.signIn('clara');
  await toggle(pressed, true);
  const list = later();
  app.answer = ({ method }: Asked) => (method === 'GET' ? list.promise : {});
  const loading = dislikes.loadAllDislikedIds();
  await toggle(pressed, false);
  list.resolve({ ids: [pressed.urn, other.urn] });
  await loading;
  assert.ok(!isDisliked(pressed) && isDisliked(other));
});

test('all dislikes: a failure is asked again, numbers and names are the same songs', async () => {
  const [a, b] = [newSong(), newSong()];
  app.answer = () => {
    throw new Refusal(500);
  };
  await dislikes.loadAllDislikedIds();
  assert.ok(!isDisliked(a));

  app.asked = [];
  app.answer = () => ({ ids: [a.urn, b.urn.split(':')[2]] });
  await dislikes.loadAllDislikedIds();
  assert.ok(isDisliked(a) && isDisliked(b));
  assert.deepEqual(
    app.asked.map((it) => it.path),
    ['/dislikes/ids'],
  );
});
