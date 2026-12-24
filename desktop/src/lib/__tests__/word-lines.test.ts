import assert from 'node:assert/strict';
import test from 'node:test';
import { layOutLyrics } from '../lyric-lines.ts';
import {
  addTap,
  canImprove,
  fitsBetter,
  isTranscribed,
  laterBy,
  lineToMark,
  placedAfter,
  plainVerses,
  richness,
  SEARCH,
  sameWords,
  type Tap,
  throughTaps,
  timedLines,
} from '../lyrics-pick.ts';
import { readWordLyrics } from '../word-lines.ts';

const syl = (time: number, duration: number, text: string, isBackground?: boolean) => ({
  time,
  duration,
  text,
  ...(isBackground ? { isBackground } : null),
});

test('reads words, singers, breaks and what is sung behind', () => {
  const lines = readWordLyrics({
    lyrics: [
      {
        time: 1000,
        duration: 1500,
        text: '',
        syllabus: [syl(1000, 400, 'one '), syl(1400, 600, 'two '), syl(2100, 300, 'ooh ', true)],
        element: { singer: 'v1' },
      },
      { time: 9000, duration: 800, text: 'three', element: { singer: 'v2' } },
      { time: 9900, duration: 800, text: 'all', element: { singer: 'v2000' } },
    ],
    metadata: { agents: { v1: { type: 'person' }, v2000: { type: 'other' } } },
  });
  assert.equal(lines[0].text, 'one two (ooh)');
  assert.deepEqual(lines[0].words?.[1], { text: 'two ', start: 0.4, end: 1 });
  assert.deepEqual(lines[1], { time: 2.5, text: '' });
  assert.deepEqual(lines[2], { time: 9, text: 'three', singer: 'v2' });

  const items = layOutLyrics(lines, true).filter((item) => !item.gap);
  assert.equal(items[0].lead.text, 'one two');
  assert.equal(items[0].behind[0].text, 'ooh');
  assert.deepEqual(
    items.map((item) => item.side),
    ['left', 'right', 'left'],
  );
});

test('searches again for a text without words, but never exchanges a chosen one', () => {
  const now = 1e12;
  const plain = { plain: 'la', synced: null, search: SEARCH };
  assert.equal(richness(plain), 1);
  assert.ok(canImprove(plain, now));
  assert.ok(!canImprove({ ...plain, askedAt: now - 1000 }, now));
  assert.ok(!canImprove({ ...plain, chosen: true }, now));
  const words = [{ time: 0, text: 'la', words: [{ text: 'la', start: 0 }] }];
  assert.ok(!canImprove({ plain: null, synced: words, search: SEARCH }, now));
  // What the earlier search took for the song is looked at once more, chosen texts are not.
  assert.ok(canImprove({ plain: null, synced: words, askedAt: now }, now));
  assert.ok(!canImprove({ plain: null, synced: words, chosen: true }, now));
});

test('tells a text of another song and one in the wrong letters', () => {
  const text = (...lines: string[]) => ({
    plain: null,
    synced: lines.map((line, time) => ({ time, text: line })),
  });
  const mine = text('ya soshla s uma', 'mne nuzhna ona');
  assert.ok(isTranscribed(mine, 'Я сошла с ума'));
  assert.ok(!isTranscribed(text('Я сошла с ума'), 'Я сошла с ума'));
  assert.ok(!isTranscribed(mine, 'Million'));
  assert.ok(sameWords(mine, text('Ya soshla s uma!', 'other line')));
  assert.ok(!sameWords(mine, text('million miles away', 'on my way home')));
  // The same words in lines of another length.
  assert.ok(sameWords(text('one two three four five'), text('one two', 'three', 'four five')));
});

test('tells how much later one text is than another', () => {
  const lines = [
    'first line',
    'second line',
    'third line',
    'fourth line',
    'fifth line',
    'sixth line',
  ];
  const a = lines.map((text, i) => ({ time: 10 + i * 4, text }));
  const b = lines.map((text, i) => ({ time: 6.5 + i * 4, text: `${text}!` }));
  assert.equal(laterBy(a, b), 3.5);
  assert.equal(laterBy(a, b.slice(0, 3)), null);
});

test('takes another text only when the voice agrees with it', () => {
  const lines = { plain: null, synced: [{ time: 1, text: 'one two' }] };
  const words = {
    plain: null,
    synced: [{ time: 1, text: 'one two', words: [{ time: 1, end: 2, text: 'one two' }] }],
  };
  const at = (score: number, sure = true, shift = 0) => ({ shift, pace: 1, score, sure });
  const now = { text: lines, place: at(5) };
  assert.equal(fitsBetter(now, { text: words, place: at(5) }), true);
  assert.equal(fitsBetter(now, { text: words, place: at(9, false) }), false);
  assert.equal(fitsBetter(now, { text: words, place: null }), false);
  assert.equal(fitsBetter(now, { text: lines, place: at(6) }), false);
  assert.equal(fitsBetter(now, { text: lines, place: at(7) }), true);
  assert.equal(fitsBetter({ text: words, place: at(5) }, { text: lines, place: at(9) }), false);
  assert.equal(fitsBetter({ text: words, place: null }, { text: lines, place: at(5) }), true);
  assert.equal(
    fitsBetter({ text: words, place: null }, { text: lines, place: at(4, false) }),
    false,
  );
});

test('places timed words after the same lines that are already placed', () => {
  const names = ['first line', 'second line', 'third line', 'fourth line', 'fifth line'];
  const known = names.map((text, i) => ({ time: 10 + i * 4, text }));
  const words = known.map(({ time, text }) => ({
    time: time - 3,
    text,
    words: [{ time: time - 3, end: time - 1, text }],
  }));
  const place = { shift: 2, pace: 0.5, score: 5, sure: true };
  const placed = placedAfter(
    { text: { plain: null, synced: known }, place },
    { plain: null, synced: words },
  );
  // The first line is heard at 10 * 0.5 + 2 by either text.
  assert.equal(placed && words[0].time * placed.pace + placed.shift, 7);
  assert.equal(
    placedAfter(
      { text: { plain: null, synced: known }, place: { ...place, sure: false } },
      { plain: null, synced: words },
    ),
    null,
  );
});

test('leaves only the words of an untimed text', () => {
  const text = '[Paroles de "X"]\n\n[Couplet 1 : A & B]\none [oh]\ntwo\n\n[Refrain]\nthree12Embed';
  assert.equal(plainVerses(text), 'one [oh]\ntwo\n\nthree');
});

test('lines that all stand at the very beginning have no times', () => {
  const lines = (...times: number[]) => times.map((time) => ({ time }));
  assert.equal(timedLines(lines(0, 0, 0)), null);
  assert.equal(timedLines([]), null);
  assert.equal(timedLines(undefined), null);
  assert.equal(timedLines(lines(0, 0, 4))?.length, 3);
});

test('lines marked while they are sung give the shift and then the speed', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  let taps = addTap([], [20, 27]);
  assert.deepEqual(throughTaps(taps, 1), { shift: 7, pace: 1 });
  near(throughTaps(taps, 1.1).shift, 5);
  // Close to the first one: a correction, not a second mark.
  taps = addTap(taps, [24, 32]);
  assert.deepEqual(taps, [[24, 32]]);
  taps = addTap(taps, [124, 142]);
  const { shift, pace } = throughTaps(taps, 1);
  near(pace, 1.1);
  near(shift, 5.6);
  // The same line in two places of the song: only the last mark is believed.
  const wrong: Tap[] = [
    [20, 90],
    [60, 65],
  ];
  assert.deepEqual(throughTaps(wrong, 1), { shift: 5, pace: 1 });
});

test('the line to wait for leaves time to get ready and is far from the marked ones', () => {
  const lines = [10, 14, 18, 30, 40].map((time) => ({ time, text: time === 14 ? ' ' : 'la' }));
  const here = { shift: 2, pace: 1 };
  assert.equal(lineToMark(lines, here, 0, []), 10);
  assert.equal(lineToMark(lines, here, 9, []), 18);
  assert.equal(lineToMark(lines, here, 9, [[17, 19]]), 40);
  assert.equal(lineToMark(lines, here, 45, []), undefined);
});
