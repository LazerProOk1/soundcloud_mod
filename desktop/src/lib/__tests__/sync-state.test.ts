import assert from 'node:assert/strict';
import { test } from 'node:test';
import { likesOnTheWay, type SyncQueue, syncState } from '../sync-state.ts';

const queue = (some: Partial<SyncQueue> = {}): SyncQueue => ({
  pendingCount: 0,
  delayedCount: 0,
  failedCount: 0,
  deadCount: 0,
  retryInSec: null,
  needsRelogin: false,
  ...some,
});

test('the queue tells first what needs the listener', () => {
  assert.deepEqual(syncState(queue()), { kind: 'done' });
  assert.deepEqual(syncState(queue({ pendingCount: 133 })), { kind: 'waiting', count: 133 });
  assert.deepEqual(syncState(queue({ pendingCount: 9, failedCount: 2 })), {
    kind: 'retrying',
    count: 2,
  });
  assert.deepEqual(syncState(queue({ pendingCount: 9, delayedCount: 4, retryInSec: 61 })), {
    kind: 'delayed',
    count: 4,
    minutes: 2,
  });
  assert.deepEqual(syncState(queue({ pendingCount: 9, failedCount: 3, deadCount: 3 })), {
    kind: 'refused',
    count: 3,
  });
  assert.deepEqual(syncState(queue({ deadCount: 3, needsRelogin: true })), { kind: 'relogin' });
});

test('only likes are counted on their page', () => {
  const likes = { ...queue({ pendingCount: 5, failedCount: 1 }), kind: 'likes' };
  const follows = { ...queue({ pendingCount: 7 }), kind: 'follows' };
  assert.equal(likesOnTheWay(queue({ pendingCount: 12, actions: [follows, likes] })), 6);
  assert.equal(likesOnTheWay(queue({ pendingCount: 7, actions: [follows] })), 0);
  assert.equal(likesOnTheWay(undefined), 0);
});
