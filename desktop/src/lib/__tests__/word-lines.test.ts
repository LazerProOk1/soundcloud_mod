import assert from 'node:assert/strict';
import test from 'node:test';
import { layOutLyrics } from '../lyric-lines.ts';
import {
  addTap,
  canImprove,
  fitsBetter,
  isTranscribed,
  lineToMark,
  placedAfter,
  plainVerses,
  richness,
  SEARCH,
  sameWords,
  type Tap,
  type Trust,
  throughTaps,
  timedLines,
  withoutCredits,
  withoutPreface,
} from '../lyrics-pick.ts';
import { readWordLyrics, withPlainSigns } from '../word-lines.ts';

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
  const wordless = { plain: null, synced: null, wordless: true };
  assert.ok(canImprove(wordless, now));
  assert.ok(!canImprove({ ...wordless, voice: {} }, now), 'nobody was heard there');
  const words = [{ time: 0, text: 'la', words: [{ text: 'la', start: 0 }] }];
  assert.ok(!canImprove({ plain: null, synced: words, search: SEARCH }, now));
  // The times of words in lrclib are rough: the better ones are asked for again.
  assert.ok(canImprove({ plain: null, synced: words, source: 'lrclib', search: SEARCH }, now));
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

test('writes a doubled apostrophe once', () => {
  const words = [{ text: "it''s", start: 0 }];
  const [line] = withPlainSigns([{ time: 0, text: "it''s", words }]);
  assert.equal(line.text, "it's");
  assert.equal(line.words?.[0].text, "it's");
  const [read] = readWordLyrics({
    lyrics: [{ time: 0, duration: 900, text: "it''s", syllabus: [syl(0, 900, "it''s")] }],
  });
  assert.equal(read.text, "it's");
});

test('takes another text only when the voice agrees with it', () => {
  const lines = { plain: null, synced: [{ time: 1, text: 'one two' }] };
  const words = {
    plain: null,
    synced: [{ time: 1, text: 'one two', words: [{ time: 1, end: 2, text: 'one two' }] }],
  };
  const at = (score: number, trust: Trust = 'sure') => ({ shift: 0, pace: 1, score, trust });
  const now = { text: lines, place: at(5) };
  assert.equal(fitsBetter(now, { text: words, place: at(5) }), true);
  assert.equal(fitsBetter(now, { text: words, place: at(9, 'likely') }), false);
  assert.equal(fitsBetter(now, { text: words, place: null }), false);
  assert.equal(fitsBetter(now, { text: lines, place: at(6) }), false);
  assert.equal(fitsBetter(now, { text: lines, place: at(7) }), true);
  assert.equal(fitsBetter({ text: words, place: at(5) }, { text: lines, place: at(9) }), false);
  assert.equal(fitsBetter({ text: words, place: null }, { text: lines, place: at(5) }), true);
  // The voice says little about the richer text and something about the other one.
  const guess = { text: words, place: at(3, 'guess') };
  assert.equal(fitsBetter(guess, { text: lines, place: at(4, 'likely') }), true);
  assert.equal(fitsBetter(guess, { text: lines, place: at(4, 'guess') }), false);
  const untimed = { text: { plain: 'one two', synced: null }, place: null };
  assert.equal(fitsBetter(untimed, { text: lines, place: at(2, 'guess') }), true);
});

const FIRST = 'red blue green grey pink black white brown gold'.split(' ');
const verses = (time: (i: number) => number, own = 'line') =>
  FIRST.map((word, i) => ({ time: time(i), text: `${word} ${own} number ${i}` }));

test('places timed words after the same lines that are already placed', () => {
  const known = verses((i) => 10 + i * 4);
  const words = known.map(({ time, text }) => ({
    time: time - 3,
    text,
    words: [{ time: time - 3, end: time - 1, text }],
  }));
  const place = { shift: 2, pace: 0.5, score: 5, trust: 'likely' as const };
  const text = { plain: null, synced: known };
  const placed = placedAfter({ text, place }, { plain: null, synced: words });
  // The first line is heard at 10 * 0.5 + 2 by either text.
  assert.equal(placed && words[0].time * placed.pace + placed.shift, 7);
  assert.equal(placed?.trust, 'likely');
  const guess = { ...place, trust: 'guess' as const };
  assert.equal(placedAfter({ text, place: guess }, { plain: null, synced: words }), null);
});

test('leaves only the words of an untimed text', () => {
  const text = '[Paroles de "X"]\n\n[Couplet 1 : A & B]\none [oh]\ntwo\n\n[Refrain]\nthree12Embed';
  assert.equal(plainVerses(text), 'one [oh]\ntwo\n\nthree');
});

test('drops the description of the song that stands before its words', () => {
  const about = '“Song” is the fourth single from the band. It features… Read More';
  const lines = [
    { time: 1.2, text: '(one two)' },
    { time: 3, text: 'three' },
  ];
  const timed = (first: string) =>
    withoutPreface({ plain: null, synced: [{ time: 0, text: first }, ...lines] })?.synced;
  assert.deepEqual(timed(`${about} [Intro]`), lines);
  assert.deepEqual(timed(`${about} zero`), [{ time: 0, text: 'zero' }, ...lines]);
  // Several paragraphs, each on its own line.
  const long = [{ time: 0, text: 'About the song.' }, { time: 0.4, text: about }, ...lines];
  assert.deepEqual(withoutPreface({ plain: null, synced: long })?.synced, lines);
  assert.equal(
    withoutPreface({ plain: `${about}\n[Verse: A]\none`, synced: null })?.plain,
    '[Verse: A]\none',
  );
  // The song has a page and no words.
  assert.equal(withoutPreface({ plain: `${about} [Instrumental]`, synced: null }), null);
  const clean = { plain: 'wait... read more books', synced: lines };
  assert.equal(withoutPreface(clean), clean);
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

const sungLines = (...all: string[]) => all.map((text, time) => ({ time, text }));

test('withoutCredits leaves only what is sung', () => {
  const sung = ['Quiet rooms, open doors', 'Nobody is home'];
  const rest = (title: string, ...top: string[]) =>
    withoutCredits(sungLines(...top, ...sung), title).map(({ text }) => text);
  assert.deepEqual(rest('River', 'River (Bonus Track) - Nina Les (Nina Lesnaya)'), sung);
  assert.deepEqual(rest('River', 'River - Nina Les/Ivan Poe', 'Nina Les/Ivan Poe/Kid Oak'), sung);
  assert.deepEqual(rest('River', 'Lyrics by：Нина Лес', 'Composed by：Нина Лес', ''), sung);
  assert.deepEqual(rest('River', 'Lyrics by Ava'), sung);
  assert.deepEqual(rest('River', '作词 : Nina Les', '曲：Nina Les'), sung);
  assert.deepEqual(rest('River', 'Nina Les/Ivan Poe'), sung);
});

test('withoutCredits keeps lines that only look like credits', () => {
  for (const line of [
    '24/7 on the road',
    'Love/hate',
    'Lyrics by the river',
    'Я говорю: иди',
    'Lake - my only friend',
    '',
  ])
    assert.equal(withoutCredits(sungLines(line, 'Nobody is home'), 'River').length, 2, line);
  // Nothing would be left.
  assert.equal(withoutCredits(sungLines('Nina Les/Ivan Poe'), 'River').length, 1);
});

test('timedLines does not believe words that last for seconds', () => {
  const line = (time: number, lasts: number) => ({
    time,
    words: [0, 1, 2, 3].map((i) => ({ start: i * lasts, end: (i + 1) * lasts })),
  });
  assert.ok(timedLines([line(0, 0.3), line(3, 0.4), line(9, 5)]));
  assert.equal(timedLines([line(0, 2.5), line(17, 3), line(36, 3.5)]), null);
});

test('timedLines does not believe long lines put one upon another', () => {
  const line = (time: number) => ({ time, text: 'Долгая строка на несколько секунд' });
  assert.equal(timedLines([10, 13, 16, 16.2, 16.2, 16.4, 16.7, 17].map(line)), null);
  assert.ok(timedLines([10, 13, 16, 16.2, 19, 22, 25].map(line)));
  assert.ok(timedLines([1, 1.1, 1.2, 1.3].map((time) => ({ time, text: 'Эй!' }))));
});
