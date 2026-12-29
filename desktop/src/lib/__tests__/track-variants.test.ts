import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dedupeSongs,
  foldUploads,
  isCalledWordless,
  isRepaced,
  isVariant,
  sameSong,
  songKey,
  withoutPace,
} from '../track-variants.ts';

const tr = (title: string, username = 'artist', extra: Record<string, unknown> = {}) =>
  ({ title, user: { username }, ...extra }) as never;

test('fan versions are detected in title and uploader', () => {
  for (const t of [
    'Bandana (slowed + reverb)',
    'Bandana sped up',
    'BANDANA SPEED UP',
    'Bandana [Nightcore]',
    'Bandana 8D Audio',
    'Bandana (Phonk Remix)',
    'Бандана (замедленная версия)',
    'Бандана ремикс',
    'Bandana (Cover)',
    'Bandana (TikTok version)',
  ]) {
    assert.equal(isVariant(tr(t)), true, t);
  }
  assert.equal(isVariant(tr('Bandana', 'slowed songs')), true);
});

test('only a changed speed counts as repaced', () => {
  for (const t of ['Bandana (slowed + reverb)', 'Bandana sped up', 'Бандана (ускоренная)'])
    assert.equal(isRepaced(tr(t)), true, t);
  assert.equal(isRepaced(tr('Bandana ( s l o w e d + r e v e r b )')), true);
  for (const t of ['Bandana (Phonk Remix)', 'Speed', 'Upspeed upper', 'S L O W hands']) {
    assert.equal(isRepaced(tr(t)), false, t);
  }
});

test('originals pass', () => {
  for (const t of [
    'Bandana',
    'Reverberation',
    'Cover Me Up',
    'Speedway',
    'Last Friday Night (T.G.I.F.)',
  ]) {
    assert.equal(isVariant(tr(t)), false, t);
  }
});

test('songKey ignores uploader prefix, brackets and feat', () => {
  assert.equal(songKey(tr('kizaru - Bandana (feat. X)')), 'bandana');
  assert.equal(songKey(tr('Bandana')), 'bandana');
});

test('dedupe keeps the most played upload, leaves short titles alone', () => {
  const a = tr('Bandana', 'kizaru', { playback_count: 1000, urn: 'a' });
  const b = tr('kizaru - Bandana', 'reupload', { playback_count: 10, urn: 'b' });
  const i1 = tr('Intro', 'x', { urn: 'i1' });
  const i2 = tr('Intro', 'y', { urn: 'i2' });
  assert.deepEqual(dedupeSongs([b, a, i1, i2]), [a, i1, i2]);
});

test('the same song retitled by the same artist is one song', () => {
  const a = {
    urn: 'a',
    title: 'World Cup (Champions)',
    duration: 180000,
    playback_count: 10,
    user: { username: 'IShowSpeed' },
  };
  const b = {
    urn: 'b',
    title: 'Champions',
    duration: 181500,
    playback_count: 99,
    user: { username: 'iShowSpeed' },
  };
  const other = {
    urn: 'c',
    title: 'Champions League',
    duration: 240000,
    user: { username: 'Queen' },
  };
  assert.ok(sameSong(a as never, b as never));
  assert.ok(!sameSong(a as never, other as never));
  // "Champions (WC 26)" is the same song by the key (brackets dropped).
  const c = {
    urn: 'd',
    title: 'Champions (WC 26)',
    duration: 180500,
    playback_count: 5,
    user: { username: 'IShowSpeed' },
  };
  assert.equal(dedupeSongs([a, b, c] as never[]).length, 1);
  // The more played upload stays.
  assert.deepEqual(
    dedupeSongs([a, b, other] as never[]).map((t: { urn: string }) => t.urn),
    ['b', 'c'],
  );
});

test('one song uploaded twice is one row, the most played', () => {
  const upload = (title: string, duration: number, playback_count: number) =>
    tr(title, 'artist', { duration, playback_count });
  const rows = foldUploads([
    upload('Повод', 180_000, 10),
    upload('Лето', 200_000, 5),
    upload('ПОВОД', 181_000, 900),
    upload('Повод', 240_000, 1),
    upload('Повод (slowed)', 180_000, 3),
  ]) as { title: string; duration: number }[];
  assert.deepEqual(
    rows.map((row) => `${row.title} ${row.duration / 1000}`),
    ['ПОВОД 181', 'Лето 200', 'Повод 240', 'Повод (slowed) 180'],
  );
});

test('the text of a sped up or slowed upload is looked up by the song itself', () => {
  for (const [upload, song] of [
    ['i like the way you kiss me slowed + reverb', 'i like the way you kiss me'],
    ['Судно super slowed', 'Судно'],
    ['After Dark - sped up', 'After Dark'],
    ['Nightcore - Angel With A Shotgun', 'Angel With A Shotgun'],
    ['Повод замедлено', 'Повод'],
    // Not a word about the pace, or nothing but it.
    ['Hurry Up', 'Hurry Up'],
    ['Slowed', 'Slowed'],
    ['Reverb', 'Reverb'],
    ['Up and Down', 'Up and Down'],
  ]) {
    assert.equal(withoutPace(upload), song);
  }
});

test('a title that says that nobody sings', () => {
  for (const title of [
    'Song (Instrumental)',
    'Dark Type Beat',
    'Песня [инструментал]',
    'Минусовка',
  ])
    assert.ok(isCalledWordless({ title }), title);
  for (const title of ['Instrumentality', 'Beat It', 'Минус один', 'Your Type'])
    assert.ok(!isCalledWordless({ title }), title);
});
