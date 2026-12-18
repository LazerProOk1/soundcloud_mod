import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLRC, readLocalLrc } from '../lyric-timing.ts';

test('one refrain can have several timestamps, including whole seconds, without exposing tags', () => {
  const source = '[ar:Example]\r\n[00:02.5][00:09] [Verse 2]\r\n[00:06]Middle';
  assert.deepEqual(parseLRC(source), [
    { time: 2.5, text: '[Verse 2]' },
    { time: 6, text: 'Middle' },
    { time: 9, text: '[Verse 2]' },
  ]);
});

test('the last valid file offset applies globally in milliseconds; positive is earlier', () => {
  const lyrics = '[00:02.00]First\n[00:04.25]Second';
  assert.deepEqual(
    parseLRC(lyrics + '\n[offset:+250]').map((l) => l.time),
    [1.75, 4],
  );
  assert.deepEqual(
    parseLRC('[offset:99]\n' + lyrics + '\n[offset:-125]\n[offset:no]').map((l) => l.time),
    [2.125, 4.375],
  );
});

test('offset clips playback at zero while keeping recorded syllables on their own audio times', () => {
  const [line] = parseLRC('[offset:+250]\n[00:00.10]<00:00.20>До<00:00.50>ма<00:01.00>');
  assert.deepEqual(line, {
    time: 0,
    text: 'Дома',
    words: [
      { text: 'До', start: 0, end: 0.25 },
      { text: 'ма', start: 0.25, end: 0.75 },
    ],
  });
});

test('an absolute syllable tag is never reused as exact timing for a repeated chorus', () => {
  const [first, repeat] = parseLRC('[00:02][00:07]<00:02.25>One <00:03.00>two');
  assert.deepEqual(first, {
    time: 2,
    text: 'One two',
    words: [
      { text: 'One ', start: 0.25, end: 1 },
      { text: 'two', start: 1 },
    ],
  });
  assert.deepEqual(repeat, { time: 7, text: 'One two' });
});

test('the 2000-line local import limit counts expanded refrains, not physical file lines', async () => {
  const tags = Array.from(
    { length: 2001 },
    (_, n) => '[' + String(Math.floor(n / 60)) + ':' + String(n % 60).padStart(2, '0') + '.00]',
  );
  assert.equal(await readLocalLrc(new Blob([tags.join('') + 'Refrain'])), null);
  const supported = await readLocalLrc(new Blob([tags.slice(1).join('') + 'Refrain']));
  assert.equal(supported?.length, 2000);
});
