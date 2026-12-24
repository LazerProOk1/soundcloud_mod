import assert from 'node:assert/strict';
import test from 'node:test';
import { ringReach, smoothBins } from '../sound-ring.ts';

test('the ring of sound closes without a seam and stays within its reach', () => {
  const levels = smoothBins(Array.from({ length: 64 }, (_, i) => Math.max(0, 1 - i / 40)));
  assert.equal(levels.length, 32);
  assert.ok(levels.every((v) => v >= 0 && v <= 1));
  assert.ok(Math.abs(ringReach(levels, 0) - ringReach(levels, 1)) < 1e-9);
  assert.ok(Math.abs(ringReach(levels, 0.2) - ringReach(levels, 0.8)) < 1e-9);
  assert.ok(Math.abs(ringReach(levels, -0.3) - ringReach(levels, 0.7)) < 1e-9);
  assert.ok(ringReach(levels, 0) > ringReach(levels, 0.5));
  assert.equal(ringReach(new Float32Array(32), 0.4), 0);
});
