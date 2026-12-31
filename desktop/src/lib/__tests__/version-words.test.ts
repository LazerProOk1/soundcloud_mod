import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchScore } from '../import-match.ts';
import { readSong } from '../song-name.ts';
import { isCalledWordless, isRepaced, isVariant, withoutPace } from '../track-variants.ts';
import { wholeWords, wordsOfKinds } from '../version-words.ts';

const upload = (title: string) =>
  ({ title, user: { username: 'Mara' }, duration: 200_000 }) as never;
const score = (want: string, got: string) =>
  matchScore({ artist: 'Mara', title: want, durationMs: 200_000 }, upload(got));
const read = (title: string, artist = 'Channel') => {
  const song = readSong(title, [artist], false);
  return song.artist ? `${song.artist} | ${song.title}` : song.title;
};

const PACE = ['slowed', 'superslowed', 'sped up', 'Speed-Up', 'spedup', 'Nightcore', 'Daycore'];
const PACE_RU = ['замедлено', 'замедленная версия', 'ускорено', 'ускоренная'];
const REMIX = ['Remix', 'RMX', 'Bootleg', 'Mashup', 'ремикс', 'мэшап', 'мешап'];
const OTHER = ['Cover', 'кавер', 'кавер-версия', '8D Audio', 'Bass Boosted'];
const NO_VOICE = ['Instrumental', 'инструментал', 'минусовка', 'Karaoke', 'караоке', 'минус'];

test('a mark of a version is known to the import, the wave and the reader of names alike', () => {
  for (const mark of [...PACE, ...PACE_RU, ...REMIX, ...OTHER, ...NO_VOICE]) {
    const title = `Quiet Rooms (${mark})`;
    assert.ok(score('Quiet Rooms', title) < score('Quiet Rooms', 'Quiet Rooms'), `import ${mark}`);
    assert.equal(score(title, title), score('Quiet Rooms', 'Quiet Rooms'), `asked for ${mark}`);
    assert.equal(isVariant(upload(title)), true, `wave ${mark}`);
    assert.equal(read(`Quiet Rooms - ${mark}`), title, `names ${mark}`);
    const paced = PACE.includes(mark) || PACE_RU.includes(mark);
    assert.equal(isRepaced({ title }), paced, `speed ${mark}`);
  }
});

test('an artist may record a song in another way: only the import cares', () => {
  for (const mark of ['Live', 'Acoustic', 'Demo', 'Edit', 'Flip']) {
    const title = `Quiet Rooms (${mark})`;
    assert.ok(score('Quiet Rooms', title) < score('Quiet Rooms', 'Quiet Rooms'), mark);
    assert.equal(isVariant(upload(title)), false, mark);
  }
});

test('a word inside another word, or with another meaning, is a part of the name', () => {
  for (const title of ['Ускорение', 'Минус один', 'Минус 30', 'Каверна', 'Undercover', 'Alive']) {
    assert.equal(isVariant(upload(title)), false, title);
    assert.equal(isRepaced({ title }), false, title);
    assert.equal(isCalledWordless({ title }), false, title);
  }
  assert.equal(read('Макс Корж - Счастье', 'Макс Корж'), 'Макс Корж | Счастье');
  assert.equal(read('Кино - Диверсия', 'Кино'), 'Кино | Диверсия');
  assert.equal(read('Кино - Часть 2', 'Channel'), 'Кино (Часть 2)');
});

test('«минус» in brackets says that nobody sings, in a name it does not', () => {
  assert.ok(
    isCalledWordless({ title: 'Повод (минус)' }) && isCalledWordless({ title: 'A [Минус]' }),
  );
  assert.ok(!isCalledWordless({ title: 'Плюс-минус' }) && !isCalledWordless({ title: 'Минус' }));
});

test('words of the name before the mark of the speed stay', () => {
  for (const [title, song] of [
    ['Hurry Up slowed + reverb', 'Hurry Up'],
    ['Slow Down - slowed', 'Slow Down'],
    ['All About That Bass slowed', 'All About That Bass'],
    ['Song slowed down', 'Song'],
    ['Song speed up + bass boosted', 'Song'],
    ['Повод замедленная версия', 'Повод'],
    ['Song version', 'Song version'],
  ])
    assert.equal(withoutPace(title), song);
});

test('a mark repeated without end does not hold the window up', () => {
  for (const piece of [
    'speed up ',
    'sped up bass boosted ',
    'super slowed ',
    'slowed + ',
    '- up ',
  ]) {
    const title = `Song ${piece.repeat(400)}!`;
    const start = performance.now();
    withoutPace(title);
    isVariant(upload(title));
    read(title);
    const ms = performance.now() - start;
    assert.ok(ms < 1_000, `${Math.round(ms)} ms for "${piece}"`);
  }
});

test('whole words of the chosen kinds, in any alphabet', () => {
  const covers = wholeWords(wordsOfKinds('cover', 'karaoke'));
  for (const text of ['Cover', 'песня(кавер)', 'караоке!', 'a-cover-b']) assert.match(text, covers);
  for (const text of ['Discover', 'Каверна', 'Remix', '']) assert.doesNotMatch(text, covers);
});
