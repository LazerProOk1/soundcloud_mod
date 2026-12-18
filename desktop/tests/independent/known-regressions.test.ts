import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { HistoryEntry } from '../../src/lib/hooks.ts';
import { summarizeListening } from '../../src/lib/listening-stats.ts';
import { player, resetPlayer, song } from './player-fixture.ts';

const [a, b, c] = [1, 2, 3].map(song);
beforeEach(resetPlayer);

test('Previous on an empty player cannot create a phantom playing track', () => {
  player.getState().prev();
  assert.equal(player.getState().isPlaying, false);
  assert.equal(player.getState().currentTrack, null);
});

test('clearing Up Next while shuffled never resurrects a second copy after unshuffle', () => {
  player.getState().play(a, [a, b, a, c]);
  player.getState().toggleShuffle();
  player.getState().clearUpcoming();
  player.getState().toggleShuffle();
  assert.deepEqual(
    player.getState().queue.map((t) => t.urn),
    [a.urn],
  );
  player.getState().next();
  assert.equal(player.getState().isPlaying, false);
});

test('last 30 days includes its endpoints, not listening events from the future', () => {
  const now = Date.parse('2026-01-31T12:00:00Z');
  const start = Date.parse('2026-01-01T12:00:00Z');
  const entries: HistoryEntry[] = [start - 1, start, now, now + 86_400_000].map((at, i) => ({
    id: String(i),
    scTrackId: `t${i}`,
    playedAt: new Date(at).toISOString(),
    artistUrn: `u${i}`,
    artistName: `Artist ${i}`,
    title: `Track ${i}`,
    duration: 60_000,
    artworkUrl: null,
  }));
  const stats = summarizeListening(entries, { now, days: 30 });
  assert.equal(stats.plays, 2);
  assert.equal(stats.minutes, 2);
  assert.deepEqual(stats.topTracks.map((t) => t.urn).sort(), ['t1', 't2']);
});

test('Sleep after this track pauses once and disarms when the player advances', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { initSleepTimer, useSleepTimer } = await import('../../src/lib/sleep-timer.ts');
  t.after(() => useSleepTimer.getState().cancel());
  player.getState().play(a, [a, b]);
  initSleepTimer();
  useSleepTimer.getState().setAfterTrack();
  assert.equal(player.getState().isPlaying, true);
  player.getState().next();
  assert.equal(player.getState().isPlaying, false);
  assert.equal(useSleepTimer.getState().afterTrack, false);
});
