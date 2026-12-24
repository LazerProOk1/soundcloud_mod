import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findRadio, mergeRadios, type RadioSong } from '../wave-radio.ts';

const song = (title: string): RadioSong => ({ artist: 'A', title, durationMs: null });
const songs = Array.from({ length: 100 }, (_, i) => song(`s${i}`));

test('radios take turns, and a song comes once', () => {
  const merged = mergeRadios([[song('a'), song('b')], [song('A'), song('c'), song('d')], []]);
  assert.deepEqual(
    merged.map((s) => s.title),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(mergeRadios([]), []);
});

test('the search ends when there are enough songs', async () => {
  let asked = 0;
  const result = await findRadio(songs, new Map(), async (s) => {
    asked++;
    return asked % 2 ? s.title : null;
  });
  assert.equal(result.whole, true);
  assert.ok(result.found.length >= 30);
  assert.ok(asked < 70);
});

test('a busy server ends the search, and the next one goes on from there', async () => {
  const known = new Map<string, string | null>();
  let asked = 0;
  let busy = true;
  const find = async (s: RadioSong) => {
    asked++;
    if (busy && asked > 3) throw { status: 503 };
    return s.title;
  };
  const first = await findRadio(songs, known, find);
  assert.equal(first.whole, false);
  assert.equal(first.found.length, 3);
  assert.ok(asked <= 9, `${asked} questions to a busy server`);

  busy = false;
  asked = 0;
  const second = await findRadio(songs, known, find);
  assert.equal(second.whole, true);
  assert.ok(second.found.length >= 30);
  assert.ok(asked <= 33, 'songs already found are not asked for again');
});

test('any other refusal is passed on', async () => {
  await assert.rejects(
    findRadio(songs, new Map(), async () => {
      throw { status: 403 };
    }),
    { status: 403 },
  );
});
