/** Whole parts of the queue that go at one press, and the way back that the message offers. */
import assert from 'node:assert/strict';
import { after, before, beforeEach } from 'node:test';
import type { Track } from '../../stores/player.ts';
import type { BlockedArtist } from '../blocked-artists.ts';
import { app, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

let running: Awaited<ReturnType<typeof startApp>>;
let player: typeof import('../../stores/player.ts').usePlayerStore;
let library: typeof import('../../stores/library-local.ts').useLibraryLocalStore;
let artists: typeof import('../block-artist.ts');
let actions: typeof import('../track-actions.ts');
let queue: typeof import('../queue-actions.ts');
/** The button in the last message. */
let bringBack: (() => void) | undefined;

before(async () => {
  Object.assign(globalThis, {
    __said: (text: string, more?: { action?: { onClick: () => void } }) => {
      app.toasts.push(text);
      bringBack = more?.action?.onClick;
    },
  });
  running = await startApp({
    sonner: `const say=(...args)=>globalThis.__said(...args);
      export const toast=Object.assign(say,{error:say,success:say});`,
    './cache': 'export const downloadTrack=async(...args)=>args',
  });
  ({ usePlayerStore: player } =
    await running.load<typeof import('../../stores/player.ts')>('/src/stores/player.ts'));
  ({ useLibraryLocalStore: library } = await running.load<
    typeof import('../../stores/library-local.ts')
  >('/src/stores/library-local.ts'));
  artists = await running.load('/src/lib/block-artist.ts');
  actions = await running.load('/src/lib/track-actions.ts');
  queue = await running.load('/src/lib/queue-actions.ts');
});
after(async () => {
  await running?.close();
});
beforeEach(() => {
  player.setState(player.getInitialState(), true);
  library.setState(library.getInitialState(), true);
  app.toasts = [];
  bringBack = undefined;
});

/** `x3` is the third song of the artist x. */
const song = (name: string) => {
  const [artist, id] = [name[0], Number(name.slice(1)) + name.charCodeAt(0) * 1000];
  return {
    id,
    urn: `soundcloud:tracks:${id}`,
    title: name,
    user: { username: artist, urn: `soundcloud:users:${artist}` },
  } as unknown as Track;
};
const songs = (names: string) => names.split(' ').map(song);
const titles = (list: Track[] | null) => (list ?? []).map((it) => it.title).join(' ');
const play = (names: string, at: number) => {
  const list = songs(names);
  player.getState().play(list[at], list);
};
const X: BlockedArtist = { ids: ['soundcloud:users:x'], name: 'X' };

const check = withKnownBugs({});

check('a blocked artist leaves the part of the queue that is still to come', () => {
  play('x1 a1 x2 a2 x3 x4', 2);
  artists.blockArtist(X);
  const now = player.getState();
  // What was heard, and what plays, stays.
  assert.equal(titles(now.queue), 'x1 a1 x2 a2');
  assert.equal(now.currentTrack?.title, 'x2');
  assert.equal(now.queueIndex, 2);
  now.next();
  assert.equal(player.getState().currentTrack?.title, 'a2');
});

check('a blocked artist does not come back when the shuffle is turned off', () => {
  play('a1 x1 a2 x2 a3', 0);
  player.getState().toggleShuffle();
  artists.blockArtist(X);
  assert.ok(!titles(player.getState().queue).includes('x'));
  player.getState().toggleShuffle();
  assert.equal(titles(player.getState().queue), 'a1 a2 a3');
});

check('the way back gives the artist and the songs, shuffled or not', () => {
  for (const shuffled of [false, true]) {
    player.setState(player.getInitialState(), true);
    play('a1 x1 a2 x2 a3', 0);
    if (shuffled) player.getState().toggleShuffle();
    const was = titles(player.getState().queue);
    artists.blockArtist(X);
    assert.equal(library.getState().blockedArtists.length, 1);
    bringBack?.();
    assert.deepEqual(library.getState().blockedArtists, []);
    assert.equal(titles(player.getState().queue), was);
    if (shuffled) player.getState().toggleShuffle();
    assert.equal(titles(player.getState().queue), 'a1 x1 a2 x2 a3');
  }
});

check('the way back does not move a queue that has gone on', () => {
  play('a1 x1 a2 a3', 0);
  artists.blockArtist(X);
  player.getState().next();
  bringBack?.();
  assert.deepEqual(library.getState().blockedArtists, []);
  const now = player.getState();
  assert.equal(now.currentTrack?.title, 'a2');
  assert.equal(now.queue[now.queueIndex].urn, now.currentTrack?.urn);
});

check('an artist who is not in the queue changes nothing in it', () => {
  play('a1 a2', 0);
  const was = player.getState().queue;
  artists.blockArtist(X);
  assert.equal(player.getState().queue, was);
  bringBack?.();
  assert.equal(player.getState().queue, was);
});

check('a cleared queue comes back by the button, also a shuffled one', () => {
  for (const what of ['all', 'upcoming'] as const) {
    player.setState(player.getInitialState(), true);
    play('a1 a2 a3 a4', 1);
    player.getState().toggleShuffle();
    const was = titles(player.getState().queue);
    queue.clearWithUndo(what);
    assert.notEqual(titles(player.getState().queue), was);
    bringBack?.();
    assert.equal(titles(player.getState().queue), was, what);
    player.getState().toggleShuffle();
    assert.equal(titles(player.getState().queue), 'a1 a2 a3 a4', what);
    assert.equal(player.getState().currentTrack?.title, 'a2');
  }
});

check('nothing to clear: nothing is said', () => {
  queue.clearWithUndo('all');
  play('a1 a2', 1);
  queue.clearWithUndo('upcoming');
  assert.deepEqual(app.toasts, []);
});

check('"play next" and "play last" put a song where they say', () => {
  play('a1 a2 a3', 0);
  actions.playTrackNext(song('b1'));
  actions.playTrackLast(song('b2'));
  actions.playTrackNext(song('b3'));
  assert.equal(titles(player.getState().queue), 'a1 b3 b1 a2 a3 b2');
  assert.equal(player.getState().currentTrack?.title, 'a1');
  assert.deepEqual(app.toasts, [
    'trackMenu.playNextDone',
    'trackMenu.playLastDone',
    'trackMenu.playNextDone',
  ]);
});

check('with nothing playing, "play next" just plays', () => {
  for (const add of [actions.playTrackNext, actions.playTrackLast]) {
    player.setState(player.getInitialState(), true);
    add(song('b1'));
    assert.equal(player.getState().currentTrack?.title, 'b1');
    assert.equal(titles(player.getState().queue), 'b1');
  }
  assert.deepEqual(app.toasts, []);
});

check.done();
