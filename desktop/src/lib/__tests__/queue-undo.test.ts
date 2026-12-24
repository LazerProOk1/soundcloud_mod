import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { player, resetPlayer, song } from '../../../tests/independent/player-fixture.ts';
import { restoreQueue } from '../queue-undo.ts';

const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(song);
beforeEach(resetPlayer);

function clear(what: 'all' | 'upcoming') {
  const { queue, originalQueue, queueIndex, currentTrack } = player.getState();
  if (what === 'all') player.getState().clearQueue();
  else player.getState().clearUpcoming();
  const kept = player.getState().queue.length;
  return { queue, originalQueue, queueIndex, currentUrn: currentTrack?.urn ?? null, kept };
}
const urns = () => player.getState().queue.map((track) => track.urn);
const all = (...tracks: (typeof a)[]) => tracks.map((track) => track.urn);

for (const what of ['all', 'upcoming'] as const) {
  test(`a cleared queue comes back whole (${what})`, () => {
    player.getState().play(b, [a, b, c, d]);
    const was = clear(what);
    player.getState().addToQueue([e]);
    player.setState((now) => restoreQueue(was, now));
    assert.deepEqual(urns(), all(a, b, c, d, e));
    assert.equal(player.getState().queueIndex, 1);
    assert.equal(player.getState().currentTrack?.urn, b.urn);
    player.getState().next();
    assert.equal(player.getState().currentTrack?.urn, c.urn);
  });
}

test('after something else was put on, only what was still to come returns', () => {
  player.getState().play(b, [a, b, c, d]);
  const was = clear('all');
  player.getState().play(e, [e]);
  player.setState((now) => restoreQueue(was, now));
  assert.deepEqual(urns(), all(e, c, d));
  assert.equal(player.getState().currentTrack?.urn, e.urn);
  assert.equal(player.getState().queueIndex, 0);
});

test('a shuffled queue gets its first order back too', () => {
  player.getState().play(a, [a, b, c, d]);
  player.getState().toggleShuffle();
  const was = clear('upcoming');
  player.setState((now) => restoreQueue(was, now));
  player.getState().toggleShuffle();
  assert.deepEqual(urns(), all(a, b, c, d));
});
