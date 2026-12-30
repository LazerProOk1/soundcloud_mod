import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goesFirst, pickByDuration, sameTimes } from '../lyrics-pick.ts';

const hit = (duration: number, synced = true) => ({
  duration,
  syncedLyrics: synced ? '[00:01.00] a' : null,
});

test('pickByDuration prefers the closest synced hit', () => {
  const list = [hit(200), hit(181, false), hit(183), hit(179)];
  assert.equal(pickByDuration(list, 180, 20, true)?.duration, 179);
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

test('a text made for this very length goes before one of another version', () => {
  const text = (duration?: number, words?: unknown[]) => ({
    plain: null,
    synced: [{ time: 1, text: 'строка', words }],
    duration,
  });
  const timed = [{ text: 'строка', start: 0 }];
  assert.equal(goesFirst(200, text(200), text(186, timed)), true);
  assert.equal(goesFirst(200, text(200), text()), true);
  // Nothing says that these words are of another version.
  assert.equal(goesFirst(200, text(200), text(201, timed)), false);
  assert.equal(goesFirst(200, text(200), text(undefined, timed)), false);
  assert.equal(goesFirst(200, text(186), text(186, timed)), false);
  // The length of a sped up song says nothing.
  assert.equal(goesFirst(undefined, text(200), text(186, timed)), false);
});
