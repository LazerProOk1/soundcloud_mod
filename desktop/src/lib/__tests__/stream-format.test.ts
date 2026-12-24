import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bitrateOf } from '../stream-format.ts';

test('the bitrate of a file snaps to a usual one through the weight of its wrapping', () => {
  assert.equal(bitrateOf((160_000 / 8) * 200 * 1.017, 200), 160);
  assert.equal(bitrateOf((96_000 / 8) * 200, 200), 96);
  assert.equal(bitrateOf((178_000 / 8) * 200, 200), 178);
});

test('without a size or a length there is no bitrate', () => {
  assert.equal(bitrateOf(0, 200), null);
  assert.equal(bitrateOf(1_000_000, 0), null);
  assert.equal(bitrateOf(1_000_000, Number.NaN), null);
});
