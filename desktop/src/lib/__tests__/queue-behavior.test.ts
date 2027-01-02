import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { player, resetPlayer, song } from '../../../tests/independent/player-fixture.ts';

const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(song);
beforeEach(resetPlayer);

test('Play next keeps the chosen order and resumes the original queue afterwards', () => {
  player.getState().play(b, [a, b, c]);
  player.getState().addToQueueNext([d, e]);
  assert.equal(player.getState().currentTrack?.urn, b.urn);
  for (const expected of [d, e, c]) {
    player.getState().next();
    assert.equal(player.getState().currentTrack?.urn, expected.urn);
  }
  player.getState().next();
  assert.equal(player.getState().isPlaying, false);
});

test('the second copy of a song in a list starts from its own place', () => {
  const again = { ...a };
  player.getState().play(again, [a, b, again, c]);
  assert.equal(player.getState().queueIndex, 2);
  player.getState().next();
  assert.equal(player.getState().currentTrack?.urn, c.urn);
  // A list kept on disk holds one object for both copies: there the row tells.
  player.getState().play(a, [a, b, a, c], 2);
  assert.equal(player.getState().queueIndex, 2);
  // The number of a row that is not its place in the queue changes nothing.
  player.getState().play(b, [a, b, c], 2);
  assert.equal(player.getState().queueIndex, 1);
  // Loaded anew, the song is no longer the same object.
  player.getState().play({ ...b }, [a, b, c]);
  assert.equal(player.getState().queueIndex, 1);
});

test('moving an upcoming song to the front of Up Next does not interrupt playback', () => {
  player.getState().play(b, [a, b, c, d]);
  player.getState().moveInQueue(3, 2);
  assert.equal(player.getState().currentTrack?.urn, b.urn);
  assert.equal(player.getState().isPlaying, true);
  player.getState().next();
  assert.equal(player.getState().currentTrack?.urn, d.urn);
  player.getState().next();
  assert.equal(player.getState().currentTrack?.urn, c.urn);
});

test('shuffle off restores order, including two copies intentionally queued by the listener', () => {
  player.getState().play(a, [a, b, c, b]);
  player.getState().toggleShuffle();
  const heard = [player.getState().currentTrack?.urn];
  for (let i = 0; i < 3; i++) {
    player.getState().next();
    heard.push(player.getState().currentTrack?.urn);
  }
  assert.equal(heard[0], a.urn);
  assert.deepEqual(heard.slice(1).sort(), [b.urn, b.urn, c.urn].sort());
  player.getState().toggleShuffle();
  assert.deepEqual(
    player.getState().queue.map((t) => t.urn),
    [a.urn, b.urn, c.urn, b.urn],
  );
});

test('removing an upcoming song while shuffled stays removed when shuffle is turned off', () => {
  player.getState().play(a, [a, b, c]);
  player.getState().toggleShuffle();
  player.getState().removeFromQueue(player.getState().queue.findIndex((t) => t.urn === b.urn));
  player.getState().toggleShuffle();
  player.getState().next();
  assert.equal(player.getState().currentTrack?.urn, c.urn);
  player.getState().next();
  assert.equal(player.getState().isPlaying, false);
});

test('of two copies of a song the removed one goes from the original order too', () => {
  const left = () => player.getState().queue.map((t) => t.urn);
  const remove = (index: number) => {
    player.getState().removeFromQueue(index);
    player.getState().toggleShuffle();
  };
  const shuffled = { currentTrack: a, queueIndex: 0, shuffle: true };
  // One object for both copies, and objects of their own as after a restart.
  for (const again of [b, { ...b }]) {
    const originalQueue = [a, b, c, again];
    player.setState({ ...shuffled, queue: [a, { ...b }, { ...b }, c], originalQueue });
    remove(2);
    assert.deepEqual(left(), [a.urn, b.urn, c.urn]);
    player.setState({ ...shuffled, queue: [a, { ...b }, { ...b }, c], originalQueue });
    remove(1);
    assert.deepEqual(left(), [a.urn, c.urn, b.urn]);
  }
  // The shuffle put the last copy first: the row itself tells which one it is.
  const last = { ...b };
  player.setState({ ...shuffled, queue: [a, last, b, c], originalQueue: [a, b, c, last] });
  remove(1);
  assert.deepEqual(left(), [a.urn, b.urn, c.urn]);
});

test('removing the playing song from the queue does not skip the one after it', () => {
  player.getState().play(b, [a, b, c]);
  player.getState().removeFromQueue(1);
  assert.equal(player.getState().currentTrack?.urn, b.urn);
  player.getState().next();
  assert.equal(player.getState().currentTrack?.urn, c.urn);
});

test('Clear upcoming preserves the playing song and permits going back through history', () => {
  player.getState().play(b, [a, b, c]);
  player.getState().clearUpcoming();
  assert.equal(player.getState().isPlaying, true);
  assert.equal(player.getState().currentTrack?.urn, b.urn);
  player.getState().next();
  assert.equal(player.getState().isPlaying, false);
  player.getState().prev();
  assert.equal(player.getState().currentTrack?.urn, a.urn);
});

test('a stale click on a queue row removed since rendering does not start playback', () => {
  player.getState().play(a, [a, b]);
  player.getState().clearUpcoming();
  player.getState().pause();
  player.getState().playFromQueue(1);
  assert.equal(player.getState().currentTrack?.urn, a.urn);
  assert.equal(player.getState().isPlaying, false);
});

test('My Wave keeps its order, and shuffling waits for the next list', () => {
  const urns = () => player.getState().queue.map((t) => t.urn);
  player.setState({ shuffle: true });
  player.getState().playWave(a, [a, b, c]);
  player.getState().addToQueue([d, e]);
  assert.deepEqual(
    urns(),
    [a, b, c, d, e].map((t) => t.urn),
  );
  player.getState().toggleShuffle();
  player.getState().toggleShuffle();
  assert.deepEqual(
    urns(),
    [a, b, c, d, e].map((t) => t.urn),
  );
  assert.equal(player.getState().originalQueue, null);

  player.getState().play(b, [a, b, c]);
  assert.equal(player.getState().wave, false);
  assert.equal(player.getState().queue[0].urn, b.urn);
  assert.deepEqual(
    player.getState().originalQueue?.map((t) => t.urn),
    [a, b, c].map((t) => t.urn),
  );
});
