import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { player, resetPlayer, song } from '../../../tests/independent/player-fixture.ts';

const sent: number[] = [];
(globalThis as { sentVolume?: number[] }).sentVolume = sent;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@tauri-apps/api/core'
      ? { url: 'volume:', shortCircuit: true }
      : next(specifier, context),
  load: (url, context, next) =>
    url === 'volume:'
      ? {
          format: 'module',
          shortCircuit: true,
          source: `export const invoke = async (_, { volume }) => void sentVolume.push(volume);
            export const isTauri = () => false;`,
        }
      : next(url, context),
});
const { initSleepTimer, sendVolume, sleepShare, useSleepTimer } = await import('../sleep-timer.ts');

beforeEach(() => {
  resetPlayer();
  sent.length = 0;
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  initSleepTimer();
});
afterEach(() => {
  useSleepTimer.getState().cancel();
  mock.timers.reset();
});

test('the volume falls to nothing over the last minute', () => {
  assert.equal(sleepShare(null, 0), 1);
  assert.equal(sleepShare(100_000, 0), 1);
  assert.equal(sleepShare(100_000, 70_000), 0.25);
  assert.equal(sleepShare(100_000, 100_000), 0);
  assert.equal(sleepShare(100_000, 200_000), 0);
});

/** The clock moves in small steps, as the timer sets the next one from inside the last. */
function pass(seconds: number) {
  for (let i = 0; i < seconds * 5; i++) mock.timers.tick(200);
}

test('the timer fades, pauses, and the next song is as loud as before', () => {
  player.getState().play(song(1), [song(1)]);
  player.getState().setVolume(80);
  useSleepTimer.getState().set(5);
  pass(4 * 60 - 1);
  assert.ok(sent.every((volume) => volume === 80));
  pass(31);
  const half = sent.at(-1)!;
  assert.ok(half > 15 && half < 25, `half a minute before the end: ${half}`);
  assert.equal(player.getState().volume, 80);
  pass(32);
  assert.equal(player.getState().isPlaying, false);
  assert.ok(sent.at(-1)! < 1);
  assert.equal(useSleepTimer.getState().endsAt, null);
  sendVolume();
  assert.equal(sent.at(-1), 80);
});

test('calling it off in the middle brings the volume back at once', () => {
  player.getState().play(song(1), [song(1)]);
  player.getState().setVolume(60);
  useSleepTimer.getState().set(5);
  pass(4 * 60 + 40);
  assert.ok(sent.at(-1)! < 10);
  useSleepTimer.getState().cancel();
  assert.equal(sent.at(-1), 60);
  assert.equal(player.getState().isPlaying, true);
});
