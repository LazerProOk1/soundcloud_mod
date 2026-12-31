import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize } from '../import-match.ts';
import { lettersOf, plainText } from '../plain-text.ts';
import { copiesIn, placesOf } from '../playlist-list.ts';
import { songKey } from '../track-variants.ts';

/** One name typed in two ways; the second letters are a sign and a mark apart. */
const ALIKE = [
  ['Ёлка', 'елка'],
  ['Мой', 'Мо\u0438\u0306'],
  ['Мо\u0301лния', 'Молния'],
  ['Ми\u0301р', 'Мир'],
  ['Beyonc\u00e9', 'Beyonce\u0301'],
  ['Beyoncé', 'beyonce'],
  ['Don’t Stop', "Don't stop!"],
  ['Quiet  Rooms', 'quiet-rooms'],
  ['Quiet Rooms \u2764\ufe0f', 'Quiet Rooms'],
  ['1\ufe0f\u20e3 Song', '1 Song'],
];

test('one name in two spellings is one text', () => {
  for (const [a, b] of ALIKE) assert.equal(plainText(a), plainText(b), a);
  assert.equal(plainText('  Том & Джерри — «Мой» №1  '), 'том джерри мой 1');
  assert.equal(lettersOf('Quiet Rooms'), lettersOf('quietrooms'));
});

test('letters that differ stay apart, and other scripts keep their marks', () => {
  assert.notEqual(plainText('Мои'), plainText('Мой'));
  assert.equal(plainText('ガラス'), 'ガラス'.normalize('NFC'));
  assert.equal(plainText('한국'), '한국');
  for (const none of ['', ' ', '🔥', '()', '???']) assert.equal(plainText(none), '');
});

test('the import, the wave and the playlist read a name in the same way', () => {
  const track = (title: string, urn: string) =>
    ({ urn, title, duration: 200_000, user: { username: 'Mara' } }) as never;
  for (const [a, b] of ALIKE) {
    assert.equal(normalize(a), normalize(b), a);
    assert.equal(songKey(track(a, '1')), songKey(track(b, '2')), a);
    assert.equal(copiesIn(placesOf([track(a, '1'), track(b, '2')]), () => 'Mara').size, 1, a);
  }
});
