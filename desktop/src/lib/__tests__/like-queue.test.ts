import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LikeOutcome, likesToSend, stopAfter } from '../like-queue.ts';

const urn = (id: number) => `soundcloud:tracks:${id}`;
const song = (id: number) => ({ urn: urn(id), permalink_url: `https://soundcloud.com/a/${id}` });
const names = (changes: { urn: string; liked: boolean }[]) =>
  changes.map((it) => `${it.liked ? '+' : '-'}${it.urn.split(':')[2]}`).join(' ');

test('the oldest like goes first, and only what SoundCloud never had', () => {
  const likes = [song(5), song(4), song(3), song(2), song(1)];
  const changes = likesToSend({ likes, reached: [urn(4), urn(1)], takenBack: [] });
  assert.equal(names(changes), '+2 +3 +5');
  assert.equal(changes[0].address, 'https://soundcloud.com/a/2');
});

test('a like is taken back only where SoundCloud has it', () => {
  const takenBack = [
    { urn: urn(7), address: 'https://soundcloud.com/a/7' },
    { urn: urn(8), address: 'https://soundcloud.com/a/8' },
    // Noted before addresses were kept.
    { urn: urn(9) },
  ];
  const changes = likesToSend({ likes: [song(1)], reached: [urn(7), urn(9)], takenBack });
  assert.equal(names(changes), '-7 +1');
});

test('songs without a page on SoundCloud stay here', () => {
  const likes = [{ urn: 'youtube:abc', permalink_url: 'https://x.example/a/b' }, { urn: urn(1) }];
  assert.deepEqual(likesToSend({ likes, reached: [], takenBack: [] }), []);
});

test('one bad song is passed over, trouble with all of them stops the sending', () => {
  const after = (...outcomes: LikeOutcome[]) => stopAfter(outcomes);
  assert.equal(after('done', 'already'), null);
  assert.equal(after('done', 'check'), 'check');
  assert.equal(after('signedOut'), 'signedOut');
  assert.equal(after('refused'), null);
  assert.equal(after('refused', 'done', 'refused'), null);
  assert.equal(after('done', 'refused', 'refused'), 'refused');
  assert.equal(after('noAnswer', 'noButton'), null);
  assert.equal(after('noButton', 'noButton'), 'page');
  assert.equal(after('gone', 'gone', 'gone', 'gone'), null);
  assert.equal(after('gone', 'gone', 'gone', 'gone', 'gone'), 'page');
});
