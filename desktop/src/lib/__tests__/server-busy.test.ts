import assert from 'node:assert/strict';
import test from 'node:test';
import { busyPause, yieldsToLater } from '../server-busy.ts';

const busy = { status: 503, body: '{"code":"api_overloaded"}', retryAfter: null };

test('a write that a busy server turned away is sent again twice, later each time', () => {
  assert.equal(busyPause('POST', '/history', busy, 0), 1_500);
  assert.equal(busyPause('PUT', '/playlists/1', busy, 1), 4_000);
  assert.equal(busyPause('DELETE', '/likes/tracks/1', busy, 2), null);
});

test('a played song waits for its place in the history longer than a click does', () => {
  assert.equal(busyPause('POST', '/history', busy, 4), 90_000);
  assert.equal(busyPause('POST', '/history', busy, 5), null);
  assert.equal(busyPause('POST', '/events', busy, 2), null);
});

test('of all reads only the list of songs is repeated here', () => {
  assert.equal(busyPause('GET', '/tracks?ids=1&limit=1&page=0', busy, 0), 1_500);
  assert.equal(busyPause('GET', '/tracks/1', busy, 0), null);
});

test('the server may name the pause, but nobody waits for a long one', () => {
  assert.equal(busyPause('POST', '/events', { ...busy, retryAfter: '3' }, 0), 3_000);
  assert.equal(busyPause('POST', '/events', { ...busy, retryAfter: '60' }, 0), null);
  assert.equal(busyPause('POST', '/events', { ...busy, retryAfter: 'soon' }, 0), 1_500);
});

test('what could appear twice, reads and other failures are left alone', () => {
  assert.equal(busyPause('POST', '/tracks/1/comments', busy, 0), null);
  assert.equal(busyPause('POST', '/playlists', busy, 0), null);
  assert.equal(busyPause('GET', '/me', busy, 0), null);
  assert.equal(busyPause('POST', '/history', { ...busy, status: 500 }, 0), null);
  assert.equal(busyPause('POST', '/history', { ...busy, body: 'profile_pending' }, 0), null);
});

test('a like gives way to a later change of it, a played song does not', () => {
  assert.equal(yieldsToLater('POST', '/likes/tracks/1'), true);
  assert.equal(yieldsToLater('DELETE', '/likes/tracks/1'), true);
  assert.equal(yieldsToLater('POST', '/history'), false);
});
