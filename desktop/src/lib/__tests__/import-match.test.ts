import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchScore, normalize, parseTextList } from '../import-match.ts';

test('parses "Artist - Title" lines, numbering and plain titles', () => {
  const text = ['1. kizaru - Bandana', 'Монеточка — гори гори гори', '', 'Just A Title'];
  assert.deepEqual(parseTextList(text.join('\n')), [
    { artist: 'kizaru', title: 'Bandana' },
    { artist: 'Монеточка', title: 'гори гори гори' },
    { artist: '', title: 'Just A Title' },
  ]);
});

test('normalize drops brackets, punctuation and ё', () => {
  assert.equal(normalize('Ёлка (feat. X) — Новый Год!'), 'елка новый год');
});

test('scores the right song above noise', () => {
  const want = { artist: 'kizaru', title: 'Bandana', durationMs: 180000 };
  const good = matchScore(want, {
    title: 'Bandana',
    duration: 181000,
    user: { username: 'kizaru' },
  } as never);
  const cover = matchScore(want, {
    title: 'Bandana (cover)',
    duration: 250000,
    user: { username: 'someone' },
  } as never);
  const other = matchScore(want, {
    title: 'Hoodie',
    duration: 180000,
    user: { username: 'kizaru' },
  } as never);
  assert.ok(good >= 5);
  assert.ok(cover < good);
  assert.equal(other, -1);
});

test('prefers the original over mashups and edits', () => {
  const want = {
    artist: 'Tame Impala',
    title: 'New Person, Same Old Mistakes',
    durationMs: 361000,
  };
  const original = matchScore(want, {
    title: 'New Person, Same Old Mistakes',
    duration: 362000,
    user: { username: 'Tame Impala' },
  } as never);
  const mashup = matchScore(want, {
    title: 'Rihanna X Tame Impala - New Person, Same Old Mistakes (mixed)',
    duration: 328000,
    user: { username: 'danielrekai' },
  } as never);
  const sped = matchScore(want, {
    title: 'New Person, Same Old Mistakes (sped up)',
    duration: 300000,
    user: { username: 'Tame Impala' },
  } as never);
  assert.ok(mashup < 2, `mashup scored ${mashup}`);
  assert.ok(sped < original);
  // Asked for a remix: a remix is not penalised.
  const remixWant = { artist: 'Justin Bieber', title: 'Yummy (Summer Walker Remix)' };
  const remix = matchScore(remixWant, {
    title: 'Yummy (Summer Walker Remix)',
    duration: 209000,
    user: { username: 'Justin Bieber' },
  } as never);
  assert.ok(remix >= 5);
});

const SONG = { artist: 'Mara Quill', title: 'Quiet Rooms', durationMs: 200_000 };
const scored = (
  title: string,
  { by = 'Mara Quill', seconds = 200, want = SONG as Parameters<typeof matchScore>[0] } = {},
) => matchScore(want, { title, duration: seconds * 1000, user: { username: by } } as never);

test('every mark of another version costs the same, and nothing when it was asked for', () => {
  for (const mark of [
    ...['remix', 'rmx', 'mix', 'mixed', 'mashup', 'bootleg', 'edit', 'flip', 'sped up', 'spedup'],
    ...['speed up', 'slowed', 'reverb', 'nightcore', '8d', 'bass boost', 'bassboosted', 'cover'],
    ...['karaoke', 'instrumental', 'live'],
  ]) {
    for (const title of [`Quiet Rooms (${mark})`, `Quiet Rooms ${mark.toUpperCase()}`]) {
      assert.equal(scored(title), scored('Quiet Rooms (remix)'), title);
      assert.ok(scored(title) < scored('Quiet Rooms'), title);
      const want = { ...SONG, title };
      assert.equal(scored(title, { want }), scored('Quiet Rooms'), title);
    }
  }
  for (const title of ['Somebody x Mara Quill - Quiet Rooms', 'Somebody vs. Mara - Quiet Rooms'])
    assert.ok(scored(title) < scored('Quiet Rooms'), title);
  // The mark of two performers may stand in the name of the artist.
  const together = { artist: 'Mara Quill x Bo', title: 'Quiet Rooms' };
  assert.ok(scored('Mara Quill x Bo - Quiet Rooms', { want: together }) >= 5);
});

test('a word that only contains a mark is a part of the name', () => {
  for (const title of ['Undercover', 'Alive', 'Credits', 'Flipper', 'Mixture'])
    assert.equal(scored(title, { want: { ...SONG, title } }), scored('Quiet Rooms'), title);
});

test('the closer the length, the better, and an unknown length says nothing', () => {
  const [same, near, far] = [200, 220, 300].map((seconds) => scored('Quiet Rooms', { seconds }));
  assert.ok(same > near && near > far, `${same} ${near} ${far}`);
  const unknown = scored('Quiet Rooms', { seconds: 0 });
  assert.ok(unknown > far && unknown < same);
  assert.equal(scored('Quiet Rooms', { want: { ...SONG, durationMs: null } }), unknown);
  // Shorter by as much is as far.
  assert.equal(scored('Quiet Rooms', { seconds: 100 }), far);
});

test('the artist may be named by the uploader or by the title, and another one is worse', () => {
  const own = scored('Quiet Rooms');
  assert.equal(scored('Mara Quill - Quiet Rooms', { by: 'Some Channel' }), own);
  assert.ok(scored('Quiet Rooms', { by: 'Somebody Else' }) < own);
  // Nobody was named: nobody is wrong.
  const want = { ...SONG, artist: '' };
  const nobody = scored('Quiet Rooms', { by: 'Somebody Else', want });
  assert.ok(nobody > scored('Quiet Rooms', { by: 'Somebody Else' }) && nobody < own);
  assert.doesNotThrow(() => matchScore(SONG, { title: 'Quiet Rooms', duration: 1 } as never));
});

test('one common word is a weak match, short words are none', () => {
  const weak = scored('Quiet Storm');
  assert.ok(weak >= 0 && weak < scored('Quiet Rooms'));
  const want = { ...SONG, title: 'To Be of It' };
  assert.equal(scored('Up to me', { want }), -1);
  assert.equal(scored('Something', {}), -1);
});

test('a list keeps the names whatever dash, number or line end it has', () => {
  const [a, b] = ['Mara', 'Quiet Rooms'];
  const same = [{ artist: a, title: b }];
  for (const line of ['Mara - Quiet Rooms', 'Mara – Quiet Rooms', 'Mara — Quiet Rooms'])
    for (const text of [line, `12. ${line}`, `3) ${line}`, `  ${line}  `, `${line}\r\n\r\n`])
      assert.deepEqual(parseTextList(text), same, JSON.stringify(text));
  assert.deepEqual(parseTextList('Mara   -   Quiet Rooms'), same);
  // A number that belongs to the name, a dash inside a word, and a second dash.
  assert.deepEqual(parseTextList('50 Cent - In Da Club\n99 Problems\nBlink-182\nA - B - C'), [
    { artist: '50 Cent', title: 'In Da Club' },
    { artist: '', title: '99 Problems' },
    { artist: '', title: 'Blink-182' },
    { artist: 'A', title: 'B - C' },
  ]);
  assert.deepEqual(parseTextList(' \n\t\r\n'), []);
});
