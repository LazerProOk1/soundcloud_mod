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

test('every word that means a fan version, with any space or dash inside', () => {
  for (const mark of [
    ...['slowed', 'super slowed', 'ultra slowed', 'superslowed', 'sped up', 'sped-up', 'spedup'],
    ...['speed up', 'speed-up', 'reverb', 'reverbed', 'nightcore', 'daycore', '8d', '8d audio'],
    ...['bass boost', 'bass boosted', 'bass-boosted', 'tiktok version', 'tiktok remix', '1 hour'],
    ...['10 hours', 'remix', 'remixes', 'rmx', 'mashup', 'bootleg', 'karaoke', 'instrumental'],
    ...['минус', 'ремикс', 'караоке', 'замедленно', 'замедлённая', 'ускоренно', 'ускоренная'],
  ])
    for (const title of [`Song ${mark}`, `Song (${mark})`, `${mark.toUpperCase()} Song`, mark])
      assert.equal(isVariant(tr(title)), true, title);
  for (const title of ['Song (кавер)', 'Song [acoustic cover]', 'cover by Mara', 'Song cover by X'])
    assert.equal(isVariant(tr(title)), true, title);
  // The names of who uploaded it and of who is credited tell it too.
  assert.equal(
    isVariant(tr('Song', 'x', { publisher_metadata: { artist: 'Mara Remixes' } })),
    true,
  );
  assert.equal(isVariant({ title: 'Song' } as never), false);
  assert.equal(isVariant({} as never), false);
  // The end of one name and the beginning of the next do not make a word.
  assert.equal(isVariant(tr('Speed', 'Up')), false);
});

test('a speed is named in many ways', () => {
  for (const title of ['Song spedup', 'Song grave + speed', 'speed + bass Song', 'Song daycore'])
    assert.equal(isRepaced(tr(title)), true, title);
  assert.equal(isRepaced({} as never), false);
  for (const [upload, song] of [
    ['Song ultra slowed', 'Song'],
    ['Song perfectly slowed', 'Song'],
    ['Song slowed down', 'Song'],
    ['Song (Live) speed up + bass boosted', 'Song (Live)'],
    ['Song tiktok version sped up', 'Song'],
    ['Song slowed & reverb', 'Song'],
    ['Song slowed and reverb', 'Song'],
    ["Song slowed n' reverb", "Song slowed n' reverb"],
    ['Song slowed n reverb', 'Song'],
    ['Song | slowed / reverb', 'Song'],
    ['Song, sped up', 'Song'],
    ['Song slowed grave', 'Song'],
    ['Daycore: Song', 'Song'],
    // Words of the tail without a word about the speed.
    ['Bass Down', 'Bass Down'],
    ['Song version', 'Song version'],
  ])
    assert.equal(withoutPace(upload), song, upload);
});

test('songKey takes away who sings along and who made it', () => {
  for (const title of ['Song Name feat. X', 'Song Name ft X', 'Song Name prod. Y', 'song   name!'])
    assert.equal(songKey(tr(title)), 'song name', title);
  assert.equal(songKey(tr('Song Name [prod. Y] (feat. X)')), 'song name');
  // Words that only begin like that stay.
  assert.equal(songKey(tr('Feather')), 'feather');
  assert.equal(songKey(tr('My Feature Song')), 'my feature song');
  assert.equal(songKey({} as never), '');
});

test('one song of one artist: the limits of the length and of the shared word', () => {
  const by = (title: string, duration: number, username = 'Mara') =>
    ({ title, duration, user: { username } }) as never;
  const song = by('World Cup (Champions)', 180_000);
  assert.ok(sameSong(song, by('Champions', 183_000)));
  assert.ok(!sameSong(song, by('Champions', 183_001)));
  assert.ok(sameSong(song, by('champions!', 177_000, 'MARA ')));
  assert.ok(!sameSong(song, by('Champions', 180_000, 'Other')));
  assert.ok(!sameSong(by('Champions', 180_000, ''), by('Champions', 180_000, '')));
  assert.ok(!sameSong(song, by('Champions', 0)) && !sameSong(by('Champions', 0), song));
  // Four letters are too few to tell a song, five are enough.
  assert.ok(!sameSong(by('Four (One)', 9_000), by('Four (Two)', 9_000)));
  assert.ok(sameSong(by('Seven (One)', 9_000), by('Seven (Two)', 9_000)));
  // The credited artist goes before the uploader.
  const credited = { title: 'Champions', duration: 180_000, user: { username: 'Label' } };
  assert.ok(sameSong(song, { ...credited, publisher_metadata: { artist: 'mara' } } as never));
  assert.ok(sameSong(by('Тёплый вечер', 9_000), by('Теплый дом', 9_000)));
});

test('of equally played uploads the first stays, wherever the most played stands', () => {
  const at = (urn: string, playback_count?: number, username = urn) =>
    tr('Bandana', username, { urn, playback_count, duration: 180_000 });
  const urns = (list: unknown[]) => list.map((it) => (it as { urn: string }).urn).join('');
  assert.equal(urns(dedupeSongs([at('a', 5), at('b', 5)])), 'a');
  assert.equal(urns(dedupeSongs([at('a'), at('b', 0)])), 'a');
  for (const order of ['abc', 'cab', 'bca']) {
    const plays: Record<string, number> = { a: 1, b: 3, c: 2 };
    const list = [...order].map((urn) => at(urn, plays[urn]));
    assert.equal(urns(dedupeSongs(list)), 'b');
    assert.equal(urns(foldUploads(list)), 'b');
  }
  assert.equal(urns(foldUploads([at('a', 5), at('b', 5)])), 'a');
  assert.equal(urns(foldUploads([at('a'), at('b')])), 'a');
  assert.equal(urns(foldUploads([at('a'), at('b', 1)])), 'b');
  assert.deepEqual([dedupeSongs([]), foldUploads([])], [[], []]);
  // Retitled by the artist: the more played one takes the place of the other.
  const named = (title: string, urn: string, playback_count: number) =>
    tr(title, 'Mara', { urn, playback_count, duration: 180_000 });
  assert.equal(
    urns(dedupeSongs([named('Champions', 'a', 9), named('Cup (Champions)', 'b', 1)])),
    'a',
  );
});
