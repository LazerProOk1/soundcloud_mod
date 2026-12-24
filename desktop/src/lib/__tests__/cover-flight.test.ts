import assert from 'node:assert/strict';
import test from 'node:test';
import { flightTransform } from '../cover-flight.ts';

test('starts the copy exactly over the clicked cover', () => {
  const from = { left: 16, top: 340, width: 40, height: 40 };
  const to = { left: 296, top: 120, width: 200, height: 200 };
  assert.equal(flightTransform(from, to), 'translate(-280px, 220px) scale(0.2)');
});
