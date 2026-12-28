import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPace } from '../pace.ts';

test('requests go at once until the server has had enough, then as the old ones pass', () => {
  const pace = createPace(3, 60_000);
  for (const now of [0, 1_000, 2_000]) {
    assert.equal(pace.wait(now), 0);
    pace.note(now);
  }
  assert.equal(pace.wait(2_000), 58_000);
  assert.equal(pace.wait(59_999), 1);
  assert.equal(pace.wait(60_000), 0);
  pace.note(60_000);
  assert.equal(pace.wait(60_000), 1_000);
});

test('what can wait leaves places to what is urgent', () => {
  const pace = createPace(3, 60_000);
  pace.note(0);
  pace.note(5_000);
  assert.equal(pace.wait(5_000, 1), 55_000);
  assert.equal(pace.wait(5_000), 0);
  pace.note(5_000);
  // Two have to pass before a place is free that is not kept for the urgent ones.
  assert.equal(pace.wait(5_000, 1), 60_000);
});

test('never more than the server takes in any minute', () => {
  const pace = createPace(20, 60_000);
  const sent: number[] = [];
  for (let now = 0; now < 600_000; now += 250) {
    if (pace.wait(now, now % 1_000 ? 5 : 0) > 0) continue;
    pace.note(now);
    sent.push(now);
  }
  for (const from of sent) {
    assert.ok(sent.filter((at) => at >= from && at < from + 60_000).length <= 20);
  }
  assert.ok(sent.length >= 195, `${sent.length} in ten minutes`);
});
