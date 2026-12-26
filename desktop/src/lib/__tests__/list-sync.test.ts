import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasListMoved, isListComing, isListPartial, listPause } from '../list-sync.ts';

const never = { status: 'refreshing', lastCompletedAt: null, retryAfterSeconds: 5 };
const yesterday = { ...never, lastCompletedAt: '2026-12-25T22:35:15Z' };

test('a list the server is still reading is on its way, and partial until it was read once', () => {
  assert.deepEqual([never, yesterday].map(isListComing), [true, true]);
  assert.deepEqual([never, yesterday].map(isListPartial), [true, false]);
  assert.ok(isListPartial({ status: 'unhydrated' }));
  // The tracks of a playlist carry the time of the last reading under another name.
  assert.ok(!isListPartial({ status: 'refreshing', observedAt: '2026-12-25T09:33:28Z' }));
  for (const done of [undefined, null, { status: 'ready' }, { ...never, errorCode: 'forbidden' }]) {
    assert.ok(!isListComing(done) && !isListPartial(done));
  }
  assert.ok(!isListComing({ status: 'conflict' }));
  assert.ok(isListComing({ status: 'conflict', conflictCode: 'catalog_incomplete' }));
});

test('the whole list is asked for again only when something has changed', () => {
  assert.ok(!hasListMoved({ ...never, conflictCode: null }, never));
  assert.ok(hasListMoved(yesterday, never));
  assert.ok(hasListMoved({ ...never, syncedItems: 200 }, never));
  assert.ok(hasListMoved(null, never));
});

test('the server is asked ever more rarely and not forever', () => {
  const pauses = Array.from({ length: 30 }, (_, asked) => listPause(asked, never));
  assert.deepEqual(pauses.slice(0, 5), [10_000, 15_000, 22_500, 33_750, 50_625]);
  assert.equal(pauses[5], 60_000);
  assert.equal(pauses[17], 300_000);
  assert.equal(pauses[29], false);
  assert.equal(listPause(0, { ...never, retryAfterSeconds: 40 }), 40_000);
});
