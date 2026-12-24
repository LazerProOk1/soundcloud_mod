import assert from 'node:assert/strict';
import test from 'node:test';
import { LEAST, quietLevels, stepLevels } from '../sound-bands.ts';

test('silence leaves every capsule at its least', () => {
  const { now } = stepLevels(quietLevels(4), Array(64).fill(0));
  assert.deepEqual(now, Array(4).fill(LEAST));
});

test('a quiet treble moves as much as a loud bass', () => {
  const bins = Array.from({ length: 64 }, (_, i) => (i < 12 ? 0.9 : 0.1));
  const loud = stepLevels(quietLevels(4), bins);
  assert.ok(loud.now.every((level) => level > 0.95));
  const half = stepLevels(
    loud,
    bins.map((v) => v / 2),
  );
  assert.ok(half.now.every((level) => level > LEAST && level < 0.6));
});
