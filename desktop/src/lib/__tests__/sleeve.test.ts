import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sleeveOf } from '../sleeve.ts';

test('one name has one sleeve, whatever the case', () => {
  assert.deepEqual(sleeveOf('Для дороги'), sleeveOf('  для Дороги'));
  assert.match(sleeveOf('').light, /^#[0-9a-f]{6}$/);
});

test('sleeves differ', () => {
  const names = ['Утро', 'Вечер', 'Ночь', 'Зал', 'Дорога', 'Дом', 'Море', 'Город'];
  assert.ok(new Set(names.map((name) => sleeveOf(name).light)).size >= 4);
});
