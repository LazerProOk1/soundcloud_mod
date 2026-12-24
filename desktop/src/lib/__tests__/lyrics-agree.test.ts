import assert from 'node:assert/strict';
import test from 'node:test';
import { placeThrough, relate, toldPlaces, usualLength } from '../lyrics-agree.ts';

const WORDS = 'red blue green grey pink black white brown gold teal lime plum'.split(' ');
/** A made up text: a line every ten seconds, timed by `time`. */
const lines = (time: (at: number) => number = (at) => at) =>
  WORDS.map((word, i) => ({ time: time(10 + i * 10), text: `${word} is number ${i}` }));
const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} ≠ ${b}`);

test('finds how the times of one text turn into those of another', () => {
  const by = relate(
    lines(),
    lines((at) => at * 0.9 + 4),
  );
  near(by?.pace ?? 0, 0.9, 0.001);
  near(by?.shift ?? 0, 4);
  // One line is timed wrong, and every line begins in another place.
  const loose = lines((at) => at - 3 + (at % 20 ? 0.2 : -0.2));
  loose[4].time += 6;
  const same = relate(lines(), loose);
  assert.equal(same?.pace, 1);
  near(same?.shift ?? 0, -3, 0.2);
});

test('does not relate texts of two songs', () => {
  const other = lines().map(({ time }, i) => ({ time, text: `something else ${i} entirely` }));
  assert.equal(relate(lines(), other), null);
  assert.equal(relate(lines(), lines().slice(0, 5)), null);
});

test('goes through one text to the place of another', () => {
  const place = placeThrough({ pace: 2, shift: 3 }, { pace: 0.5, shift: 1 });
  // 10 in the first text is 23 in the second one, and that is heard at 12.5.
  assert.equal(10 * place.pace + place.shift, 12.5);
});

test('takes the length most copies of a text agree on', () => {
  // The last line begins at 120: the first copy was given to a shorter song, the last to a mix.
  assert.equal(usualLength(lines(), [95, 140, 128, 139.4, 600]), 140);
  assert.equal(usualLength(lines(), [95]), undefined);
});

test('tells where a text belongs by the lengths of the other releases', () => {
  const versions = [{ lines: lines((at) => at + 5), lengths: [150] }];
  const told = toldPlaces(lines(), versions, 135);
  // The same recording played in nine tenths of the time.
  assert.ok(told.some(({ pace, shift }) => Math.abs(pace - 0.9) < 1e-6 && shift === 4.5));
  // Most releases are as long as this one: it is not sped up, whatever the odd one says.
  const usual = [{ lines: lines(), lengths: [135, 135.5, 134.6, 150] }];
  assert.ok(toldPlaces(lines(), usual, 135).every(({ pace }) => Math.abs(pace - 1) < 0.03));
});
