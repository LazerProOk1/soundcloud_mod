import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLRC } from '../lyric-timing.ts';

test('enhanced LRC preserves punctuation and spacing without inventing gaps between syllables', () => {
  const [line] = parseLRC('[00:10.00]<00:10.500>Све<00:11.00>ти, <00:12.250>ночь!<00:13.00>');
  assert.equal(line.text, 'Свети, ночь!');
  assert.deepEqual(line.words, [
    { text: 'Све', start: 0.5, end: 1 },
    { text: 'ти, ', start: 1, end: 2.25 },
    { text: 'ночь!', start: 2.25, end: 3 },
  ]);
});

test('missing final cutoff has a known onset but no synthesized word duration', () => {
  const [line] = parseLRC('[00:01.00]<00:01.25>海<00:02.00>辺');
  assert.deepEqual(line.words, [
    { text: '海', start: 0.25, end: 1 },
    { text: '辺', start: 1 },
  ]);
});

test('line-only lyrics never acquire fake word times and an instrumental break survives parsing', () => {
  assert.deepEqual(parseLRC('[00:01.00] Only a line\n[00:03.50]\n[00:10.00] Again'), [
    { time: 1, text: 'Only a line' },
    { time: 3.5, text: '' },
    { time: 10, text: 'Again' },
  ]);
});

test('broken timing falls back to readable text without erasing literal angle brackets', () => {
  for (const raw of [
    '<00:02.50>A <00:02.20>B <3',
    '<00:01.10>A <00:02.30>B <3',
    'A <00:02.30>B <3',
    '<00:02.10>A <00:06.00>B <3',
    '<00:72.10>A <00:02.50>B <3',
  ]) {
    const [line] = parseLRC('[00:02.00]' + raw + '\n[00:04.50]Next');
    assert.deepEqual(line, { time: 2, text: 'A B <3' });
  }
});

test('local LRC input accepts a timed file but rejects prose or an oversized upload before reading it', async () => {
  const { readLocalLrc } = await import('../lyric-timing.ts');
  assert.equal(typeof readLocalLrc, 'function', 'local lyric import is available');
  const ok = await readLocalLrc(new Blob(['\uFEFF[00:04.25]Свет']));
  assert.deepEqual(ok, [{ time: 4.25, text: 'Свет' }]);
  assert.equal(await readLocalLrc(new Blob(['An ordinary note'])), null);
  assert.equal(await readLocalLrc(new Blob(['[00:01.00]\n[00:02.30]'])), null);
  const oversized = {
    size: 2_000_000,
    text() {
      throw new Error('must not read');
    },
  };
  assert.equal(await readLocalLrc(oversized), null);
});

test('word fill uses the audio clock precisely, including seeks backwards and reduced-motion mode', async () => {
  const { wordFill } = await import('../lyric-timing.ts');
  assert.equal(typeof wordFill, 'function', 'word painting uses source timestamps');
  const part = { text: 'Свет', start: 0.5, end: 2.5 };
  assert.equal(wordFill(part, 0.4, false), 0);
  assert.equal(wordFill(part, 1, false), 0.25);
  assert.equal(wordFill(part, 3, false), 1);
  assert.equal(wordFill(part, 0.6, true), 1);
  assert.equal(wordFill(part, 0.2, true), 0);
  assert.equal(wordFill({ text: 'А', start: 2 }, 2, false), 1);
});

test('a line keeps its word times when only its end runs into the next line', () => {
  const starts = (lrc: string) => parseLRC(lrc)[0].words?.map((w) => [w.text, w.start, w.end]);
  assert.deepEqual(starts('[00:10.00]<00:10.00>раз <00:11.00>два<00:12.90>\n[00:12.80]дальше'), [
    ['раз ', 0, 1],
    ['два', 1, 2.9],
  ]);
  assert.equal(starts('[00:10.00]<00:10.00>раз <00:12.90>два\n[00:12.80]дальше'), undefined);
  // The end of a word and the start of the next one, both marked.
  assert.deepEqual(
    starts('[00:10.00]<00:10.00>раз<00:10.50> <00:10.50>два<00:11.00>\n[00:12.80]дальше'),
    [
      ['раз ', 0, 0.5],
      ['два', 0.5, 1],
    ],
  );
});
