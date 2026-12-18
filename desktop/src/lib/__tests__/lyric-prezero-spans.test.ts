import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLRC, wordFill } from '../lyric-timing.ts';

test('when several syllables lead the audio, elapsed spans remain distinct before the first rendered frame', () => {
  const [line] = parseLRC('[offset:+500]\n[00:00.10]<00:00.150>A<00:00.25>B<00:00.40>C<00:00.75>D');
  assert.equal(line.time, 0);
  assert.deepEqual(line.words, [
    { text: 'A', start: -0.35, end: -0.25 },
    { text: 'B', start: -0.25, end: 0 },
    { text: 'C', start: 0, end: 0.25 },
    { text: 'D', start: 0.25 },
  ]);
  assert.deepEqual(
    line.words?.map((word) => wordFill(word, 0, false)),
    [1, 1, 0, 0],
  );
});
