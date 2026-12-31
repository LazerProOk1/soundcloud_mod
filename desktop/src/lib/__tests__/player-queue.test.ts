/**
 * The queue is kept twice while it is shuffled: as it plays and as it was. Every action has to
 * change both, so all of them go through the same questions here.
 */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { player, resetPlayer, song } from '../../../tests/independent/player-fixture.ts';
import type { Track } from '../../stores/player.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

const [a, b, c, d, e, f, g] = [1, 2, 3, 4, 5, 6, 7].map(song);
const now = () => player.getState();
const names = (tracks: Track[] | null) => (tracks ?? []).map((track) => track.id);
const sorted = (tracks: Track[] | null) => names(tracks).sort((x, y) => x - y);
const placeInQueue = (track: Track) => now().queue.findIndex((it) => it.urn === track.urn);
beforeEach(resetPlayer);

/** The same numbers every time, so that a failure can be repeated. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state * 48271) % 2147483647;
    return state % sides;
  };
}

/** What a listener can do to the queue, and what has to be in it afterwards. */
const ACTIONS: Record<string, { act: () => void; left: Track[] }> = {
  'a song is put on by itself': { act: () => now().play(f), left: [a, b, c, d, e, f] },
  'songs are added to the end': {
    act: () => now().addToQueue([f, g]),
    left: [a, b, c, d, e, f, g],
  },
  'songs are to be played next': {
    act: () => now().addToQueueNext([f, g]),
    left: [a, b, c, d, e, f, g],
  },
  'a song that is there is added again': {
    act: () => now().addToQueue([b]),
    left: [a, b, b, c, d, e],
  },
  'a song to come is removed': {
    act: () => now().removeFromQueue(placeInQueue(d)),
    left: [a, b, c, e],
  },
  'the playing song is removed': {
    act: () => now().removeFromQueue(now().queueIndex),
    left: [a, b, d, e],
  },
  'a song is moved': { act: () => now().moveInQueue(4, 1), left: [a, b, c, d, e] },
  'another list is given': { act: () => now().setQueue([e, c, a]), left: [a, c, e] },
  'another list is put on': { act: () => now().play(g, [f, g, a]), left: [a, f, g] },
  'the next song plays': { act: () => now().next(), left: [a, b, c, d, e] },
  'a row of the queue is clicked': { act: () => now().playFromQueue(3), left: [a, b, c, d, e] },
};

const check = withKnownBugs({
  'play() without a list does not add the song to originalQueue': [
    'a song is put on by itself: nothing is lost when shuffle is turned off',
  ],
  'toggleShuffle looks for the playing song by its urn and finds the first copy': [
    'the second copy of a song goes on from its own place when shuffle is turned off',
  ],
  'moveInQueue puts a hole into the queue for a row that is not there': [
    'a row that is no longer there is not moved',
  ],
});

for (const [action, { act, left }] of Object.entries(ACTIONS)) {
  check(`${action}: the queue has what it should have`, () => {
    now().play(c, [a, b, c, d, e]);
    act();
    assert.deepEqual(sorted(now().queue), sorted(left));
  });

  check(`${action}: nothing is lost when shuffle is turned off`, () => {
    for (let round = 0; round < 20; round++) {
      resetPlayer();
      now().play(c, [a, b, c, d, e]);
      now().toggleShuffle();
      act();
      const { currentTrack } = now();
      const removed = action === 'the playing song is removed';
      now().toggleShuffle();
      assert.deepEqual(sorted(now().queue), sorted(left));
      assert.equal(now().originalQueue, null);
      assert.equal(now().currentTrack, currentTrack);
      if (!removed) assert.equal(now().queue[now().queueIndex]?.urn, currentTrack?.urn);
    }
  });
}

check('whatever is done in whatever order, the queue and its first order hold the same', () => {
  for (let seed = 1; seed <= 300; seed++) {
    resetPlayer();
    const roll = dice(seed);
    let next = 10;
    const history: string[] = [];
    const deeds: Record<string, () => void> = {
      list: () => {
        const list = Array.from({ length: 1 + roll(6) }, () => song(next++));
        now().play(list[roll(list.length)], list);
      },
      add: () => now().addToQueue([song(next++), song(next++)]),
      playNext: () => now().addToQueueNext([song(next++)]),
      remove: () => {
        const at = roll(now().queue.length || 1);
        if (at !== now().queueIndex) now().removeFromQueue(at);
      },
      move: () => {
        const { length } = now().queue;
        if (length > 0) now().moveInQueue(roll(length), roll(length));
      },
      next: () => now().next(),
      prev: () => now().prev(),
      row: () => now().playFromQueue(roll(now().queue.length || 1)),
      clear: () => now().clearUpcoming(),
      shuffle: () => now().toggleShuffle(),
    };
    for (let step = 0; step < 25; step++) {
      const deed = Object.keys(deeds)[roll(Object.keys(deeds).length)];
      history.push(deed);
      deeds[deed]();
      const { queue, originalQueue, queueIndex, currentTrack, shuffle } = now();
      const told = `seed ${seed}: ${history.join(', ')}`;
      if (currentTrack) assert.equal(queue[queueIndex]?.urn, currentTrack.urn, told);
      if (shuffle && originalQueue) assert.deepEqual(sorted(queue), sorted(originalQueue), told);
      if (!shuffle) assert.equal(originalQueue, null, told);
      assert.ok(queue.every(Boolean), told);
    }
  }
});

check('the second copy of a song goes on from its own place when shuffle is turned off', () => {
  // One song stands in the list twice: as an object of its own and as one object.
  for (const again of [{ ...a }, a]) {
    resetPlayer();
    now().play(again, [a, b, again, c], 2);
    now().toggleShuffle();
    now().toggleShuffle();
    assert.equal(now().queueIndex, 2, 'turned on in the middle of the list');
    resetPlayer();
    now().toggleShuffle();
    now().play(again, [a, b, again, c], 2);
    now().toggleShuffle();
    now().next();
    assert.equal(now().currentTrack?.urn, c.urn, 'put on while shuffled');
  }
});

check('a row that is no longer there is not moved', () => {
  now().play(a, [a, b, c]);
  now().moveInQueue(7, 1);
  assert.deepEqual(names(now().queue), [1, 2, 3]);
});

check('a row that is no longer there is not removed', () => {
  now().play(b, [a, b, c]);
  now().removeFromQueue(3);
  assert.deepEqual(names(now().queue), [1, 2, 3]);
  assert.equal(now().queueIndex, 1);
});

check('songs of every move stand where they were put, and the same song plays', () => {
  for (let from = 0; from < 5; from++)
    for (let to = 0; to < 5; to++)
      for (const playing of [a, b, c, d, e]) {
        resetPlayer();
        now().play(playing, [a, b, c, d, e]);
        now().moveInQueue(from, to);
        const expected = [1, 2, 3, 4, 5].filter((id) => id !== from + 1);
        expected.splice(to, 0, from + 1);
        assert.deepEqual(names(now().queue), expected);
        assert.equal(now().queue[now().queueIndex], playing);
      }
});

check('an empty queue and its ends hold still', () => {
  for (const act of [now().next, now().prev, now().togglePlay, now().clearUpcoming]) {
    act();
    assert.equal(now().currentTrack, null);
    assert.equal(now().isPlaying, false);
  }
  now().play(a, [a, b]);
  now().prev();
  assert.equal(now().currentTrack, a);
  now().playFromQueue(2);
  now().playFromQueue(-1);
  assert.equal(now().currentTrack, a);
  now().next();
  now().next();
  // The last song stays in the bar, stopped.
  assert.deepEqual([now().currentTrack, now().isPlaying], [b, false]);
  now().toggleRepeat();
  assert.equal(now().repeat, 'all');
  now().next();
  assert.deepEqual([now().currentTrack, now().isPlaying], [a, true]);
});

check('one song alone can be shuffled and repeated', () => {
  now().play(a, [a]);
  now().toggleShuffle();
  now().toggleRepeat();
  now().next();
  assert.deepEqual([now().currentTrack, now().queueIndex, now().isPlaying], [a, 0, true]);
  now().toggleShuffle();
  assert.deepEqual(names(now().queue), [1]);
});

check('news about a song reach every copy of it, also in the first order', () => {
  now().play(b, [a, b, c, b]);
  now().toggleShuffle();
  now().replaceTrackMetadata({ ...b, title: 'New name' });
  now().setCurrentTrackAccess('preview');
  assert.equal(now().currentTrack?.title, 'New name');
  now().toggleShuffle();
  assert.deepEqual(
    now().queue.map((track) => track.title),
    ['Demo 1', 'New name', 'Demo 3', 'New name'],
  );
  // A song that is nowhere changes nothing at all.
  const { queue } = now();
  now().replaceTrackMetadata(g);
  assert.equal(now().queue, queue);
});

check.done();
