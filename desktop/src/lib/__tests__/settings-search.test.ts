import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSettingsGroup } from '../../components/settings/settings-search.ts';

const rows = ['Output device Headphones', 'Normalise earphone volume', ''];

test('matches all query words within a single setting, in any order', () => {
  assert.deepEqual(matchSettingsGroup('  HEAD  device ', 'Playback', rows), [true, false, false]);
  assert.deepEqual(matchSettingsGroup('device volume', 'Playback', rows), [false, false, false]);
});

test('matches category and setting names together, but a category alone keeps all controls', () => {
  assert.deepEqual(matchSettingsGroup('playback volume', 'Playback', rows), [false, true, false]);
  assert.deepEqual(matchSettingsGroup('PLAYBACK', 'Playback', rows), [true, true, true]);
  assert.deepEqual(matchSettingsGroup('  ', 'Playback', rows), [true, true, true]);
});

test('handles accented Latin and both spellings of Russian ё without changing unrelated letters', () => {
  assert.deepEqual(matchSettingsGroup('темная', 'Интерфейс', ['Тёмная тема', 'тест']), [
    true,
    false,
  ]);
  assert.deepEqual(matchSettingsGroup('cafe', 'Theme', ['Café', 'Keyboard']), [true, false]);
  assert.deepEqual(matchSettingsGroup('зайка', 'Поиск', ['заика']), [false]);
});
