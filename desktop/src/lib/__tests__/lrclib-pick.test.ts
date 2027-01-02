import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickByDuration, sameTimes } from '../lyrics-pick.ts';

const hit = (duration: number, synced = true) => ({
  duration,
  syncedLyrics: synced ? '[00:01.00] a' : null,
});

test('pickByDuration prefers the closest synced hit', () => {
  const list = [hit(200), hit(181, false), hit(183), hit(179)];
  assert.equal(pickByDuration(list, 180, 20, true)?.duration, 179);
});

test('pickByDuration takes the time of words when the recording is the same', () => {
  const withWords = (duration: number) => ({ ...hit(duration), hasWordSync: true });
  const [near, same, far] = [hit(180), withWords(181), withWords(184)];
  assert.equal(pickByDuration([near, far, same], 180, 20, true), same);
  assert.equal(pickByDuration([near, far], 180, 20, true), near);
});

test('pickByDuration rejects far hits in strict mode only', () => {
  const list = [hit(240)];
  assert.equal(pickByDuration(list, 180, 4, false), null);
  assert.equal(pickByDuration(list, 180, 20, true)?.duration, 240);
});

test('sameTimes knows a copy of a timed text from another version', () => {
  const at = (...times: number[]) => times.map((time) => ({ time }));
  assert.equal(sameTimes(at(1, 5, 9), at(1.01, 5, 9)), true);
  assert.equal(sameTimes(at(1, 5, 9), at(3, 7, 11)), false);
  assert.equal(sameTimes(at(1, 5), at(1, 5, 9)), false);
  assert.equal(sameTimes([], []), false);
});
