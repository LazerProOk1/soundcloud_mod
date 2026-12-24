import assert from 'node:assert/strict';
import test from 'node:test';
import { bandAt, bandX, curvePath, gainAt, gainY } from '../eq-curve.ts';

test('a point of the board and its gain find each other', () => {
  for (const gain of [-12, -4.5, 0, 3, 12]) assert.equal(gainAt(gainY(gain)), gain);
  assert.equal(gainAt(-50), 12);
  assert.equal(gainAt(150), -12);
  for (let i = 0; i < 10; i++) assert.equal(bandAt(bandX(i)), i);
  assert.equal(bandAt(-5), 0);
  assert.equal(bandAt(100), 9);
});

test('the curve goes through every gain and never past them', () => {
  const gains = [0, 0, 6, 6, 0, -3, -9, 0, 0, 12];
  const path = curvePath(gains);
  const ys = [...path.matchAll(/-?[\d.]+/g)].map(Number).filter((_, i) => i % 2 === 1);
  for (const gain of gains) assert.ok(ys.some((y) => Math.abs(y - gainY(gain)) < 0.02));
  // The handles of a cubic hold the whole curve between them.
  assert.ok(Math.min(...ys) >= gainY(12) - 0.02);
  assert.ok(Math.max(...ys) <= gainY(-9) + 0.02);
});
