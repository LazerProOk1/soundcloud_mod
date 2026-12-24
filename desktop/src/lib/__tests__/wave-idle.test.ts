import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BANDS, restingMotion, setSound, stepMotion, toBands } from '../scene.ts';

const run = (motion: ReturnType<typeof restingMotion>, seconds: number, playing: boolean) => {
  let moving = true;
  for (let t = 0; t < seconds && moving; t += 1 / 60) {
    moving = stepMotion(motion, 1 / 60, playing, true);
  }
  return moving;
};

test('the ribbon moves with the music and asks for no more frames once it stops', () => {
  const motion = restingMotion();
  setSound(0.8, 0.7, Array(BANDS).fill(0.5));
  assert.equal(run(motion, 2, true), true, 'music keeps it moving');
  assert.ok(motion.amp > 0.7 && motion.phase > 1);
  assert.equal(run(motion, 8, false), false, 'a pause lets it settle');
  assert.equal(motion.flow, 0);
  const at = motion.phase;
  assert.equal(stepMotion(motion, 1 / 60, false, true), false);
  assert.equal(motion.phase, at);
});

test('the analyser is folded into smooth bands, bass first', () => {
  const bins = Array.from({ length: 64 }, (_, i) => (i < 4 ? 1 : 0));
  const bands = toBands(bins);
  assert.equal(bands.length, BANDS);
  assert.ok(bands[0] > 0.9 && bands[BANDS - 1] === 0);
});
