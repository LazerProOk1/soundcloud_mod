import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findSlips,
  fitsLength,
  isLost,
  isOtherVersion,
  placeThrough,
  putRight,
  relate,
  toldPlaces,
  usualLength,
} from '../lyrics-agree.ts';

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

test('tells where a text belongs by the lengths of the releases', () => {
  const versions = [{ lines: lines((at) => at + 5), lengths: [150] }];
  const told = toldPlaces(lines(), versions, 135);
  // The same recording played in nine tenths of the time.
  assert.ok(told.some(({ pace, shift }) => Math.abs(pace - 0.9) < 1e-6 && shift === 4.5));
  // Nobody knows the length of the text: it may still stand right, or run at the usual pace.
  for (const usual of [1, 0.981]) assert.ok(told.some(({ pace }) => pace === usual));
});

test('believes the length a text came with before all others', () => {
  const versions = [{ lines: lines(), lengths: [140, 141, 139.4] }];
  const first = toldPlaces(lines(), versions, 135, 135.2)[0];
  assert.deepEqual([first.pace, first.shift], [1, 0]);
  assert.ok(toldPlaces(lines(), versions, 135, 135.2).every((one) => one.votes <= first.votes));
  // A length the text does not fit into says nothing.
  near(toldPlaces(lines(), versions, 135, 60)[0].pace, 135 / 140, 0.001);
});

test('a text of another version is lost when nothing tells its place', () => {
  assert.ok(!isOtherVersion(230.5, 231) && !isOtherVersion(230.5) && isOtherVersion(74, 121));
  const at = (pace: number, votes: number) => ({ pace, shift: 0, votes });
  const slowed = { repaced: true, told: [at(1.07, 9), at(1, 9 / 8)] };
  assert.ok(isLost(null, slowed));
  assert.ok(!isLost({ pace: 1, score: 3.1 }, slowed));
  // Only the lengths speak: they are believed when the title tells of a changed speed.
  assert.ok(!isLost({ pace: 1.07, score: 0 }, slowed));
  assert.ok(isLost({ pace: 1.07, score: 0 }, { ...slowed, repaced: false }));
  assert.ok(isLost({ pace: 1.07, score: 0 }, { repaced: true, told: [at(1.07, 9), at(1.16, 3)] }));
});

test('a text made for this length goes before one with another verse, but not before an equal one', () => {
  const known = { synced: lines(), duration: 200 };
  const cut = lines((at) => (at < 80 ? at : at - 14));
  assert.equal(fitsLength(200, known, { synced: cut, duration: 186 }), true);
  assert.equal(fitsLength(200, known, { synced: cut }), true);
  // It only ends earlier: every line is in its place.
  assert.equal(fitsLength(200, known, { synced: lines(), duration: 186 }), false);
  assert.equal(fitsLength(200, known, { synced: cut, duration: 201 }), false);
  assert.equal(fitsLength(200, { ...known, duration: 186 }, { synced: cut, duration: 186 }), false);
  // The length of a sped up song says nothing.
  assert.equal(fitsLength(undefined, known, { synced: cut, duration: 186 }), false);
});

test('a line timed wrong goes where all others have it', () => {
  // Everybody presses the key a little differently at every line.
  const hand = (n: number) =>
    lines().map((line, i) => ({ ...line, time: line.time + n / 5 + ((i * (n + 3)) % 7) * 0.07 }));
  const others = [0, 1, 2, 3].map((n) => ({ lines: hand(n), lengths: [200] }));
  const wrong = lines().map((line, i) => (i === 5 ? { ...line, time: line.time + 2 } : line));
  const [[at, time], ...more] = findSlips(wrong, others, 200);
  assert.equal(at, 5);
  near(time, lines()[5].time, 0.4);
  assert.deepEqual(more, []);
  assert.equal(putRight(wrong, [[at, time]])[5].time, time);
  assert.deepEqual(findSlips(lines(), others, 200), []);
  // Three are not enough, copies of one text are one, and another recording says nothing.
  assert.deepEqual(findSlips(wrong, others.slice(1), 200), []);
  const copies = [0, 0.5, 1, 1.5].map((n) => ({
    lines: hand(0).map((line) => ({ ...line, time: line.time + n })),
    lengths: [200],
  }));
  assert.deepEqual(findSlips(wrong, copies, 200), []);
  const longer = others.map((other) => ({ ...other, lengths: [205] }));
  assert.deepEqual(findSlips(wrong, longer, 200), []);
});
