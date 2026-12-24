import assert from 'node:assert/strict';
import test from 'node:test';
import { busyPause, untilAnswered, untilFree, yieldsToLater } from '../server-busy.ts';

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

test('the lists of the listener are asked for until a busy server answers', () => {
  assert.equal(untilFree(40, { status: 503 }), true);
  assert.equal(untilFree(0, { status: 500 }), true);
  assert.equal(untilFree(1, { status: 500 }), false);
  assert.equal(untilFree(1, new Error('No network')), false);
});

test('the profile is asked for with longer pauses, and only while somebody needs it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pass = async (ms: number) => {
    t.mock.timers.tick(ms);
    await new Promise((resolve) => setImmediate(resolve));
  };
  let asked = 0;
  const answer = untilAnswered(
    async () => {
      if (++asked < 3) throw { status: 503 };
      return 'profile';
    },
    () => true,
  );
  await pass(0);
  await pass(999);
  assert.equal(asked, 1);
  await pass(1);
  assert.equal(asked, 2);
  await pass(1_999);
  assert.equal(asked, 2);
  await pass(1);
  assert.equal(await answer, 'profile');

  let tries = 0;
  const watched = untilAnswered(
    async () => {
      if (++tries < 6) throw { status: 503 };
      return 'page';
    },
    () => true,
    4_000,
  );
  await pass(0);
  for (const pause of [1_000, 2_000, 4_000, 4_000, 4_000]) await pass(pause);
  assert.equal(await watched, 'page');

  let needed = true;
  let stray = 0;
  const left = untilAnswered(
    async () => {
      stray++;
      throw { status: 503 };
    },
    () => needed,
  );
  const refused = assert.rejects(left, { status: 503 });
  await pass(0);
  needed = false;
  await pass(1_000);
  await refused;
  assert.equal(stray, 1);

  await assert.rejects(
    untilAnswered(
      async () => {
        throw { status: 401 };
      },
      () => true,
    ),
    { status: 401 },
  );
});
