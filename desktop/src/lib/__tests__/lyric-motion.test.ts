import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  flowsBackwards,
  letterPose,
  linePose,
  RESTING,
  rideWaves,
  type Spring,
  SUNG,
  stepSpring,
  sungWords,
  WAITING,
  WAVE_MS,
  wordPose,
} from '../lyric-motion.ts';

const read = (words: ReturnType<typeof sungWords>) =>
  words.map((w) => w.cells.map((c) => c.text).join('|') + (w.space ? '_' : '')).join('');

test('syllables of one word stay together, spaces divide words', () => {
  const words = sungWords([
    { text: 'Hel', start: 0, end: 0.2 },
    { text: 'lo ', start: 0.2, end: 0.5 },
    { text: 'my', start: 0.5, end: 0.7 },
    { text: ' friend', start: 0.7 },
  ]);
  assert.equal(read(words), 'Hel|lo_my_friend');
  assert.equal(words[2].cells[0].end, undefined);
});

test('one mark over several words shares its time between them', () => {
  const words = sungWords([{ text: 'on my way', start: 1, end: 1.7 }]);
  assert.equal(read(words), 'on_my_way');
  assert.deepEqual(
    words.map((w) => [Number(w.start.toFixed(2)), Number(w.end.toFixed(2))]),
    [
      [1, 1.2],
      [1.2, 1.4],
      [1.4, 1.7],
    ],
  );
});

test('a held word is cut into letters, unless its script joins them', () => {
  const [held] = sungWords([{ text: 'love', start: 0, end: 2 }]);
  assert.equal(held.held, true);
  assert.deepEqual(
    held.cells.map((c) => [c.text, c.start]),
    [
      ['l', 0],
      ['o', 0.5],
      ['v', 1],
      ['e', 1.5],
    ],
  );
  assert.equal(sungWords([{ text: 'حبيبي', start: 0, end: 2 }])[0].held, false);
  assert.equal(sungWords([{ text: 'love', start: 0, end: 0.5 }])[0].held, false);
  assert.ok(flowsBackwards('يا hello'));
  assert.ok(!flowsBackwards('привет, hello'));
});

test('a word waits, swells and settles; the wave stands on the letter being sung', () => {
  const [word] = sungWords([{ text: 'love', start: 1, end: 3 }]);
  assert.equal(wordPose(word, 0.5), WAITING);
  assert.ok(wordPose(word, 2).scale > 1.02);
  assert.equal(wordPose(word, 3), SUNG);
  const at = [0, 1, 2, 3].map((i) => letterPose(word, i, 2.25).scale);
  assert.equal(at.indexOf(Math.max(...at)), 2);
});

test('a whole line glows only while it is sung', () => {
  assert.equal(linePose(1, 3, 1), RESTING);
  assert.equal(linePose(1, 3, 3), RESTING);
  assert.ok(linePose(1, 3, 2).glow > linePose(1, 3, 1.2).glow);
});

test('a spring comes to rest at its goal, late frames included', () => {
  for (const dt of [1 / 120, 1 / 30, 1]) {
    const s: Spring = { at: 0, speed: 0 };
    let steps = 0;
    while (stepSpring(s, 1, dt, 2, 0.6)) assert.ok(++steps < 2000 && Math.abs(s.at) < 2);
    assert.equal(s.at, 1);
  }
});

test('a line waits for its wave, and a new one goes on top of what is left of the last', () => {
  const { duration, places } = rideWaves([{ by: 100, start: 160 }]);
  assert.equal(duration, WAVE_MS + 160);
  assert.equal(places[5], 100);
  assert.ok(places[25] < 40);
  assert.equal(places[places.length - 1], 0);

  const later = rideWaves([
    { by: 100, start: 160 - 400 },
    { by: 50, start: 0 },
  ]);
  const left = places[Math.round((400 / duration) * (places.length - 1))];
  assert.ok(Math.abs(later.places[0] - 50 - left) < 1);
  assert.equal(later.places[later.places.length - 1], 0);
});
