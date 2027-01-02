import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLyricsFile } from '../lyrics-file.ts';

const word = (text: string, start: number, end: number) => ({ text, start, end });

test('the time of every word is read from a lyricsfile', () => {
  const file = `version: '1.0'
metadata:
  title: "Song: one"
lines:
- text: 'It''s: late'
  start_ms: 8000
  end_ms: 9500
  words:
  - text: 'It''s: '
    start_ms: 8000
  - text: late
    start_ms: 8500
- text: no words here
  start_ms: 12000
plain: |-
  It's: late
  no words: here
`;
  assert.deepEqual(parseLyricsFile(file), [
    { time: 8, text: "It's: late", words: [word("It's: ", 0, 0.5), word('late', 0.5, 1.5)] },
    { time: 12, text: 'no words here' },
  ]);
});

test('the order and the indents of a lyricsfile may differ', () => {
  const file = `lines:
  - text: раз "два"
    words:
      - text: "раз "
        start_ms: 1000
      - text: "\\"два\\""
        start_ms: 5000
        end_ms: 5400
    start_ms: 1000
  - text: слова не те
    start_ms: 7000
    words:
      - text: другие
        start_ms: 7000
`;
  assert.deepEqual(parseLyricsFile(file), [
    { time: 1, text: 'раз "два"', words: [word('раз ', 0, 1), word('"два"', 4, 4.4)] },
    { time: 7, text: 'слова не те' },
  ]);
  assert.deepEqual(parseLyricsFile('[00:01.00]раз'), []);
});
