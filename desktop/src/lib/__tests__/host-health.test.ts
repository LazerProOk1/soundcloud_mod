import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { isHealthy, markHealthy, markUnhealthy, pickHealthy } from '../host-health.ts';

const [first, second, third] = ['one.invalid', 'two.invalid', 'three.invalid'];
const hosts = [first, second, third];
beforeEach(() => mock.timers.enable({ apis: ['Date'], now: 1_000_000 }));
afterEach(() => {
  for (const host of hosts) markHealthy(host);
  mock.timers.reset();
});

test('the first host is asked while it answers, then the next one that does', () => {
  assert.equal(pickHealthy(hosts), first);
  markUnhealthy(first);
  assert.equal(pickHealthy(hosts), second);
  markUnhealthy(second);
  assert.equal(pickHealthy(hosts), third);
  // A host that answers is used at once, without waiting for its time.
  markHealthy(first);
  assert.equal(pickHealthy(hosts), first);
});

test('when none answers, the first one is asked all the same', () => {
  for (const host of hosts) markUnhealthy(host);
  assert.equal(pickHealthy(hosts), first);
  assert.equal(pickHealthy([first]), first);
});

test('a host is left alone for half a minute after its last failure', () => {
  markUnhealthy(first);
  mock.timers.tick(20_000);
  assert.equal(isHealthy(first), false);
  markUnhealthy(first);
  mock.timers.tick(20_000);
  assert.equal(isHealthy(first), false);
  mock.timers.tick(10_001);
  assert.equal(isHealthy(first), true);
  assert.equal(pickHealthy(hosts), first);
});

test('a host nobody has asked yet, and one that fails, do not touch each other', () => {
  markUnhealthy(second);
  assert.equal(isHealthy(first), true);
  assert.equal(isHealthy('never-seen.invalid'), true);
  markHealthy('never-seen.invalid');
  assert.equal(isHealthy(second), false);
});
