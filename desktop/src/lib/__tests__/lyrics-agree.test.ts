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
import { dice } from './fixtures/dice.ts';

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

/** A number between two others. */
function between(seed: number) {
  const roll = dice(seed);
  return (a: number, b: number) => a + roll() * (b - a);
}

/** A song with a refrain: lines of two to six words, one to six seconds apart. */
function madeUp(seed: number, count = 40) {
  const from = between(seed);
  const verse = () =>
    Array.from({ length: Math.round(from(2, 6)) }, () => `w${Math.floor(from(0, 300))}`).join(' ');
  const refrain = [verse(), verse(), verse()];
  let time = from(1, 20);
  return Array.from({ length: count }, (_, i) => {
    time += from(1, 6);
    return { time, text: i % 10 < 3 ? refrain[i % 10] : verse(), roll: from(0, 1) };
  });
}

test('finds the place of any text, whoever timed it and however the lines are broken', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const from = between(seed * 7);
    const [pace, shift] = [from(0.7, 1.4), from(-8, 20)];
    const text = madeUp(seed);
    const other = text
      // One line in eight is not there, and every line is a little early or late.
      .filter((line) => line.roll > 0.12)
      .map((line) => ({
        time: line.time * pace + shift + from(-0.25, 0.25),
        text: line.roll > 0.5 ? line.text.toUpperCase() : `${line.text.replaceAll(' ', ', ')}!`,
      }));
    const by = relate(text, other);
    assert.ok(by, `seed ${seed}`);
    for (const { time } of [text[0], text[20], text[39]])
      near(time * by.pace + by.shift, time * pace + shift, 0.4);
    // The way back leads to the same place.
    const back = relate(other, text);
    assert.ok(back, `seed ${seed}`);
    near((text[20].time * by.pace + by.shift) * back.pace + back.shift, text[20].time, 0.4);
  }
});

test('a text stands where it stands in itself', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const by = relate(madeUp(seed), madeUp(seed));
    assert.equal(by?.pace, 1);
    near(by?.shift ?? 9, 0, 1e-9);
  }
  // The letter that Russian texts leave out.
  const russian = (word: string) =>
    lines().map((line) => ({ ...line, text: `${word} ${line.text}` }));
  near(relate(russian('Ещё'), russian('еще'))?.shift ?? 9, 0, 1e-9);
});

test('texts of different songs are never related', () => {
  for (let seed = 1; seed <= 150; seed++)
    assert.equal(relate(madeUp(seed), madeUp(seed + 1000)), null, `seed ${seed}`);
});

test('a text with a verse more is not the same recording', () => {
  // The first half is in its place, the second half comes 40 seconds later.
  const longer = lines((at) => (at > 65 ? at + 40 : at));
  assert.equal(relate(lines(), longer), null);
  // With the verse close to the end, most of the text agrees.
  const late = lines((at) => (at > 95 ? at + 40 : at));
  near(relate(lines(), late)?.shift ?? 9, 0);
});

test('eight lines in common are enough, seven are not', () => {
  const common = (count: number) => lines().slice(0, count);
  assert.equal(relate(lines(), common(7)), null);
  near(relate(lines(), common(8))?.pace ?? 0, 1);
  assert.equal(relate([], []), null);
  assert.equal(relate(lines(), []), null);
  assert.equal(
    relate(
      lines(),
      lines().map((line) => ({ ...line, text: '♪ …' })),
    ),
    null,
  );
});

test('lines that all stand at one time tell no speed', () => {
  assert.equal(
    relate(
      lines(),
      lines(() => 0),
    ),
    null,
  );
  assert.equal(
    relate(
      lines(() => 0),
      lines(),
    ),
    null,
  );
  // Nobody plays a song three times as fast.
  assert.equal(
    relate(
      lines(),
      lines((at) => at * 3),
    ),
    null,
  );
});

test('the usual length does not depend on the order of the copies, nor changes their list', () => {
  const lengths = [139.4, 128, 140, 600, 95, 140.6];
  for (let turn = 0; turn < lengths.length; turn++) {
    const turned = [...lengths.slice(turn), ...lengths.slice(0, turn)];
    const was = [...turned];
    near(usualLength(lines(), turned) ?? 0, 140, 0.7);
    assert.deepEqual(turned, was);
  }
  // Exactly at the last line is still possible; a minute of silence after it is not.
  assert.equal(usualLength(lines(), [120]), 120);
  assert.equal(usualLength(lines(), [180]), undefined);
  assert.equal(usualLength([], [30]), 30);
  assert.equal(usualLength(lines(), []), undefined);
});

test('a text that all agree with has no slips, and a slip needs four who tell of it', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const from = between(seed * 13);
    const text = madeUp(seed);
    // Everyone timed the song on their own: a little off, each in another way.
    const versions = Array.from({ length: 5 }, () => {
      const shift = from(-2, 2);
      return {
        lengths: [240],
        lines: text.map(({ time, text: words }) => ({
          time: time + shift + from(-0.15, 0.15),
          text: words,
        })),
      };
    });
    assert.deepEqual(findSlips(text, versions, 240), [], `seed ${seed}`);
    const at = 5 + Math.floor(from(0, 25));
    const gap = Math.min(3, text[at + 1].time - text[at].time);
    if (gap < 1.5) continue;
    const slipped = text.map((line, i) => (i === at ? { ...line, time: line.time + gap } : line));
    const slips = findSlips(slipped, versions, 240);
    assert.deepEqual(
      slips.map(([line]) => line),
      [at],
      `seed ${seed}`,
    );
    near(putRight(slipped, slips)[at].time, text[at].time, 0.4);
    assert.deepEqual(findSlips(slipped, versions.slice(0, 3), 240), [], `seed ${seed}`);
    // Texts for a recording of another length have no say.
    const others = versions.map((version) => ({ ...version, lengths: [250] }));
    assert.deepEqual(findSlips(slipped, others, 240), [], `seed ${seed}`);
  }
});

test('nothing is told of a text that no release has', () => {
  assert.deepEqual(
    toldPlaces(lines(), [], 140).map(({ pace, shift }) => [pace, shift]),
    [
      [1, 0],
      [0.981, 0],
    ],
  );
  // A release that ends before the last line belongs to something else.
  const short = [{ lines: lines((at) => at + 5), lengths: [100] }];
  assert.equal(toldPlaces(lines(), short, 140).length, 2);
});

test('a length told twice speaks twice as loud', () => {
  const versions = [{ lines: lines(), lengths: [140, 140.2, 160] }];
  const told = toldPlaces(lines(), versions, 140);
  const votes = (pace: number) => told.find((one) => Math.abs(one.pace - pace) < 0.002)?.votes;
  assert.equal(votes(1), 2 + 2 / 8);
  assert.equal(votes(140 / 160), 1);
});
