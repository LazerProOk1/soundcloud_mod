import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  flowsBackwards,
  GLIDES,
  inkOf,
  LYRIC_MOTIONS,
  linePose,
  RESTING,
  rideWaves,
  type Spring,
  stepSpring,
  sungWords,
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

test('a held word is lit in one piece, a quick one by its syllables', () => {
  const of = (secs: number) =>
    sungWords([
      { text: 'mor', start: 0, end: secs / 2 },
      { text: 'ning', start: secs / 2, end: secs },
    ])[0];
  assert.deepEqual(of(2).cells, [{ text: 'morning', start: 0, end: 2 }]);
  assert.equal(of(2).held, true);
  assert.equal(of(0.5).cells.length, 2);
  assert.equal(of(0.5).held, false);
  assert.ok(flowsBackwards('يا hello'));
  assert.ok(!flowsBackwards('привет, hello'));
});

test('the light of a word is ahead of the voice, and never a flicker', () => {
  const [word] = sungWords([{ text: 'love', start: 1, end: 3 }]);
  assert.equal(inkOf(word, word, 0.9, 0.2), 0);
  assert.equal(inkOf(word, word, 2.6, 0.2), 1);
  assert.ok(inkOf(word, word, 2.6, 0) < 1);
  assert.ok(inkOf(word, word, 2, 0.2) > inkOf(word, word, 2, 0));
  const [quick] = sungWords([{ text: 'oh', start: 1, end: 1.05 }]);
  assert.ok(inkOf(quick, quick, 1.05, 0.2) < 1);
  // The second half of a word waits for the first.
  const [twice] = sungWords([
    { text: 'hel', start: 0, end: 0.4 },
    { text: 'lo', start: 0.4, end: 0.8 },
  ]);
  const [first, second] = twice.cells.map((cell) => inkOf(cell, twice, 0.25, 0.2));
  assert.ok(first > 0.9 && second === 0);
});

test('words move as far as the listener wants, in every way to move', () => {
  const [word] = sungWords([{ text: 'love', start: 1, end: 3 }]);
  for (const motion of LYRIC_MOTIONS) {
    const pose = (elapsed: number, force: number) =>
      wordPose(word, elapsed, { motion, force, ahead: 0.2 });
    for (const elapsed of [0.5, 1.2, 2, 2.9, 3.5]) {
      const { scale, lift, glow } = pose(elapsed, 0);
      assert.deepEqual([scale, Math.abs(lift), glow], [1, 0, 0]);
      // Calm: a word never grows or jumps so much that the eye follows it and not the text.
      const far = pose(elapsed, 2);
      assert.ok(Math.abs(far.scale - 1) < 0.06 && Math.abs(far.lift) <= 0.16, motion);
    }
    assert.ok(pose(2, 1).glow > pose(0.5, 1).glow);
  }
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
  const glide = GLIDES.normal;
  const { duration, places } = rideWaves([{ by: 100, start: 160 }], glide);
  assert.equal(duration, glide.ms + 160);
  assert.equal(places[5], 100);
  assert.ok(places[25] < 40);
  assert.equal(places[places.length - 1], 0);
  // No line goes past its place and back.
  for (const way of Object.values(GLIDES))
    assert.ok(rideWaves([{ by: 100, start: 0 }], way).places.every((y) => y >= 0 && y <= 100));

  const later = rideWaves(
    [
      { by: 100, start: 160 - 400 },
      { by: 50, start: 0 },
    ],
    glide,
  );
  const left = places[Math.round((400 / duration) * (places.length - 1))];
  assert.ok(Math.abs(later.places[0] - 50 - left) < 1.5);
  assert.equal(later.places[later.places.length - 1], 0);
});
