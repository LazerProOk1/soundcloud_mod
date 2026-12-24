import assert from 'node:assert/strict';
import test from 'node:test';
import { planTransition, startOfMusic } from '../transition-plan.ts';

const edges = (musicEndSecs: number, fadeOutStartSecs: number, musicStartSecs = 0) => ({
  musicStartSecs,
  musicEndSecs,
  fadeOutStartSecs,
});

test('a plain transition is always as long as chosen', () => {
  assert.deepEqual(planTransition(200, edges(190, 180), 5, false), { at: 195, length: 5 });
  assert.deepEqual(planTransition(200, null, 5, true), { at: 195, length: 5 });
});

test('silence at the end is left out', () => {
  assert.deepEqual(planTransition(200, edges(188, 184), 5, true), { at: 184, length: 4 });
});

test('a song that ends on its last beat gets a short overlap', () => {
  assert.deepEqual(planTransition(200, edges(200, 199.8), 6, true), { at: 197.5, length: 2.5 });
});

test('a long fade is followed only as far as makes sense', () => {
  assert.deepEqual(planTransition(200, edges(200, 170), 6, true), { at: 191, length: 9 });
});

test('a silent opening is skipped', () => {
  assert.equal(startOfMusic(edges(200, 200, 3.15)), 3);
  assert.equal(startOfMusic(edges(200, 200, 0.4)), 0);
  assert.equal(startOfMusic(null), 0);
});
