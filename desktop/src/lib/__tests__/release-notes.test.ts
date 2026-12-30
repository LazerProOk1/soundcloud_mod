import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseNotes } from '../release-notes.ts';

const RUSSIAN = `## SoundCloud Mod 9.9

![Mod](https://example.com/own.webp)

**In English.** The full list is further down.

### Главное

- Новое меню
`;
const REST = `
<details>
<summary>Все изменения по коммитам (на английском)</summary>

- a commit
</details>

### Какой файл скачать
`;
const ENGLISH = `
<details open>
<summary><b>In English</b></summary>

### Highlights

- New menu

### Which file to download

- the installer
</details>
`;

test('the notes of a release are shown in the language of the app', () => {
  const body = RUSSIAN + ENGLISH + REST;
  assert.deepEqual(releaseNotes(body, 'ru').lines, ['### Главное', '- Новое меню']);
  assert.deepEqual(releaseNotes(body, 'en').lines, ['### Highlights', '- New menu']);
  assert.equal(releaseNotes(body, 'en').banner, 'https://example.com/own.webp');
});

test('notes without an English part are shown as they are', () => {
  assert.deepEqual(releaseNotes(RUSSIAN + REST, 'en').lines, ['### Главное', '- Новое меню']);
  assert.match(releaseNotes('- One fix', 'en').banner, /banner\.webp$/);
});
