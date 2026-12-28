import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listSearch } from '../list-search.ts';

const finds = (query: string, ...texts: (string | null)[]) => listSearch(query)(...texts);

test('letters that people type in another way are the same', () => {
  assert.ok(finds('елка', 'Ёлка'));
  assert.ok(finds('ёлка', 'Елка'));
  assert.ok(finds('beyonce', 'Beyoncé'));
  assert.ok(finds('Mötley', 'Motley Crue'));
  assert.ok(!finds('мои', 'Мой'));
});

test('signs do not stand in the way', () => {
  for (const query of ["don't", 'don’t', 'dont'])
    for (const title of ["Don't Stop", 'Don’t Stop', 'Dont Stop']) assert.ok(finds(query, title));
  assert.ok(finds('земфира хочешь', 'Земфира - Хочешь?'));
  assert.ok(finds('acdc', 'AC/DC') === false && finds('ac dc', 'AC/DC'));
});

test('the artist and the title are searched together, in any order', () => {
  assert.ok(finds('земфира хочешь', 'Хочешь?', 'Земфира'));
  assert.ok(finds('хочешь зем', 'Хочешь?', 'Земфира'));
  assert.ok(!finds('земфира искала', 'Хочешь?', 'Земфира'));
  // A word of several is looked for at the beginning of words only.
  assert.ok(!finds('я ты', 'Моя мечты'));
});

test('a piece is still found as it is written', () => {
  assert.ok(finds('eve', 'Seven'));
  assert.ok(finds('???', 'What???', null));
  assert.ok(finds('c++', 'C++ song') && !finds('$$$', 'Money'));
  assert.ok(finds('夜に', '夜に駆ける') && finds('사랑', '내 사랑'));
});
