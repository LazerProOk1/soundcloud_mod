import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EMPTY_TASTE,
  HEARD_REST_MS,
  mixIn,
  onFinished,
  onMoreLikeThis,
  onNotThis,
  onPlayed,
  onSkip,
  rankWave,
} from '../wave-rank.ts';

const t = (urn: string, artist: string) => ({ urn, user: { urn: artist, username: artist } });

test('a skip hides the song but only nudges the artist', () => {
  let taste = onSkip(EMPTY_TASTE, t('1', 'a'), 3);
  assert.equal(taste.artists.a, -0.3);
  assert.deepEqual(taste.skippedSongs, ['1']);
  taste = onSkip(taste, t('2', 'a'), 20);
  assert.equal(taste.artists.a, -0.4);
  taste = onSkip(taste, t('3', 'a'), 90);
  assert.equal(taste.artists.a, -0.4);
  taste = onFinished(taste, t('4', 'a'));
  assert.equal(taste.artists.a, 0.1);
  const big = Array.from({ length: 20 }, (_, i) => t(String(i), `art${i}`));
  assert.ok(!rankWave(big, taste).some((x) => x.urn === '1'));
});

test('"Not this" bans the track; blocked artists disappear', () => {
  let taste = onNotThis(EMPTY_TASTE, t('x', 'b'));
  taste = onNotThis(taste, t('y', 'b'));
  const out = rankWave([t('x', 'b'), t('y', 'b'), t('z', 'b'), t('k', 'c')], taste);
  assert.deepEqual(
    out.map((x) => x.urn),
    ['k'],
  );
});

test('liked artists move forward, same artist is never back to back', () => {
  const taste = onMoreLikeThis(onMoreLikeThis(EMPTY_TASTE, t('0', 'fav')), t('0', 'fav'));
  const tracks = [t('1', 'a'), t('2', 'a'), t('3', 'b'), t('4', 'c'), t('5', 'fav'), t('6', 'fav')];
  const out = rankWave(tracks, taste).map((x) => x.urn);
  assert.ok(out.indexOf('5') < 4, out.join());
  for (let i = 1; i < out.length; i++) {
    const a = tracks.find((x) => x.urn === out[i - 1])?.user.urn;
    const b = tracks.find((x) => x.urn === out[i])?.user.urn;
    assert.notEqual(a, b, out.join());
  }
});

test('two artists do not take turns while there are others', () => {
  // Two artists have most of the songs, and the first places.
  const names = 'a a a a b b b b c d e f a b g h'.split(' ');
  const out = rankWave(
    names.map((name, i) => t(String(i), name)),
    EMPTY_TASTE,
  ).map((x) => x.user.urn);
  assert.equal(out.join(' '), 'a b c d e a b f g h a b a b a b');
  assert.equal(
    rankWave(
      [...'aabbcc'].map((name, i) => t(String(i), name)),
      EMPTY_TASTE,
    )
      .map((x) => x.user.urn)
      .join(''),
    'abcabc',
  );
});

test('recently played tracks rest only when there is enough else', () => {
  let taste = EMPTY_TASTE;
  for (const u of ['1', '2']) taste = onPlayed(taste, t(u, 'z'));
  const small = [t('1', 'a'), t('2', 'b'), t('3', 'c')];
  assert.equal(rankWave(small, taste).length, 3);
  const big = Array.from({ length: 20 }, (_, i) => t(String(i), `art${i}`));
  const out = rankWave(big, taste).map((x) => x.urn);
  assert.ok(!out.includes('1') && !out.includes('2'));
});

test('mixIn puts one familiar track after every two others', () => {
  const out = mixIn(
    [t('1', 'a'), t('2', 'b'), t('3', 'c'), t('4', 'd')],
    [t('L', 'l'), t('M', 'm')],
  );
  assert.deepEqual(
    out.map((x) => x.urn),
    ['1', '2', 'L', '3', '4', 'M'],
  );
});

test('mixIn keeps the extra tracks left over when the base runs out', () => {
  // An empty YouTube Music radio must not empty the wave of server tracks.
  assert.deepEqual(
    mixIn([], [t('A', 'a'), t('B', 'b')]).map((x) => x.urn),
    ['A', 'B'],
  );
  assert.deepEqual(
    mixIn([t('1', 'a'), t('2', 'b')], [t('L', 'l'), t('M', 'm'), t('N', 'n')]).map((x) => x.urn),
    ['1', '2', 'L', 'M', 'N'],
  );
});

test('a track heard in the wave rests for four days', () => {
  const t = (n: number) => ({ urn: `t${n}`, user: { urn: `a${n}` } });
  const pool = Array.from({ length: 20 }, (_, i) => t(i));
  const now = 1_000_000_000_000;
  const taste = onPlayed(EMPTY_TASTE, t(3), now);
  // Plenty of fresh tracks: the heard one is out.
  assert.ok(!rankWave(pool, taste, 12, now).some((x) => x.urn === 't3'));
  // Four days later it is back.
  assert.ok(rankWave(pool, taste, 12, now + HEARD_REST_MS + 1).some((x) => x.urn === 't3'));
  // Too few fresh ones: it comes back, but last.
  const few = rankWave([t(1), t(3), t(2)], taste, 12, now);
  assert.equal(few.at(-1)?.urn, 't3');
});
