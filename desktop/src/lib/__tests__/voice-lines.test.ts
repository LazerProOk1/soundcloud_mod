import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layOutLyrics } from '../lyric-lines.ts';
import { parseLRC } from '../lyric-timing.ts';
import { agrees, heardLines, sungLines, type VoicePlace } from '../voice-lines.ts';

const word = (text: string, start: number, end: number) => ({ text, start, end });
const placed = (time: number, words = [word('слово', 0, 1)], byText = time) => ({
  time,
  byText,
  words,
});

test('only what is sung goes to the model', () => {
  const synced = [
    { time: 0, text: '[Куплет 1: Аня]' },
    { time: 1, text: 'Первая строка (x2)' },
    { time: 5, text: '' },
    { time: 9, text: 'F: Вторая строка' },
  ];
  assert.deepEqual(sungLines({ synced, plain: null }), [
    { time: 1, text: 'Первая строка', singer: 'Аня' },
    { time: 9, text: 'Вторая строка', singer: 'F' },
  ]);
});

test('an untimed text gets times, breaks and the singers of its titles', () => {
  const text = {
    synced: null,
    plain: '[Verse: Ann]\nfirst line here\n\n[Verse: Bob]\nsecond line',
  };
  const sung = sungLines(text);
  assert.deepEqual(
    sung.map((line) => [line.text, line.time]),
    [
      ['first line here', null],
      ['second line', null],
    ],
  );
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [
      placed(10, [word('first ', 0, 1), word('line ', 1, 1.5), word('here', 1.5, 2)]),
      placed(20, [word('second ', 0, 0.5), word('line', 0.5, 1)]),
    ],
    again: [],
  };
  const lines = heardLines(sung, place, text);
  assert.deepEqual(
    lines.map(({ time, text, singer }) => [time, text, singer]),
    [
      [10, 'first line here', 'Ann'],
      [12, '', 'Ann'],
      [20, 'second line', 'Bob'],
    ].map(([time, text, singer]) => [time, text, text ? singer : undefined]),
  );
});

test('the word times of the text go before the heard ones, at the pace of the recording', () => {
  const text = {
    plain: null,
    synced: [
      { time: 10, text: 'раз два', words: [word('раз ', 0, 1), word('два', 1, 2)] },
      { time: 20, text: 'этой строки здесь нет' },
      { time: 30, text: 'не расслышали' },
    ],
  };
  const place: VoicePlace = {
    text: 0,
    pace: 0.5,
    lines: [placed(5.3, [word('раз два', 0, 0.7)], 5), null, placed(7, [])],
    again: [],
  };
  assert.deepEqual(heardLines(sungLines(text), place, text), [
    {
      time: 5,
      text: 'раз два',
      singer: undefined,
      words: [word('раз ', 0, 0.5), word('два', 0.5, 1)],
    },
    { time: 7, text: 'не расслышали', singer: undefined },
  ]);
});

test('a chorus sung once more stands among the lines where it is heard', () => {
  const text = {
    plain: null,
    synced: [
      { time: 1, text: 'припев', words: [word('припев', 0, 1)] },
      { time: 3, text: 'куплет' },
    ],
  };
  const again = { ...placed(8, [word('припев', 0, 2)]), line: 0 };
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [placed(1), placed(20)],
    again: [again],
  };
  const lines = heardLines(sungLines(text), place, text);
  assert.deepEqual(
    lines.map(({ time, text, words }) => [time, text, words?.[0].end]),
    [
      [1, 'припев', 1],
      [2, '', undefined],
      [8, 'припев', 2],
      [10, '', undefined],
      [20, 'куплет', 1],
    ],
  );
});

test('a mark of the listener stands when the voice is elsewhere', () => {
  const sung = [10, 20, 30].map((time) => ({ time, text: 'строка' }));
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [placed(13), placed(23), placed(33)],
    again: [],
  };
  assert.equal(agrees(sung, place, { shift: 2.4, pace: 1 }), true);
  assert.equal(agrees(sung, place, { shift: 0, pace: 1 }), false);
  assert.equal(agrees(sung, { ...place, lines: [null, null, null] }, { shift: 3, pace: 1 }), false);
});

test('words the model cannot read sound along with the line when they are in brackets', () => {
  const text = { plain: null, synced: parseLRC('[00:05.00]раз два（空を 見上げ）') };
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [placed(5, [word('раз ', 0, 0.5), word('два (空を 見上げ)', 0.5, 1)])],
    again: [],
  };
  const lines = heardLines(sungLines(text), place, text);
  const [line] = layOutLyrics(lines, true).filter((item) => !item.gap);
  assert.deepEqual([line.lead.text, line.lead.start, line.lead.end], ['раз два', 0, 1]);
  assert.deepEqual(
    line.behind.map(({ text, start, end }) => [text, start, end]),
    [['空を 見上げ', 0, 1]],
  );
});

test('small words nobody heard are sung one by one after the word before them', () => {
  const behind = (words: ReturnType<typeof word>[]) => {
    const text = { plain: null, synced: [5, 8].map((time) => ({ time, text: 'строка' })) };
    const place = { text: 0, pace: 1, lines: [placed(5, words), placed(8)], again: [] };
    const [line] = heardLines(sungLines(text), place, text);
    const at = (secs = 0) => Number(secs.toFixed(2));
    return line.words?.map(({ text, start, end }) => [text, at(start), at(end)]);
  };
  assert.deepEqual(behind([word('раз ', 0, 1), word("два (тс-с) (don't stop)", 1, 2)]), [
    ['раз ', 0, 1],
    ['два ', 1, 2],
    ['(тс-с) ', 2, 2.25],
    ["(don't ", 2.25, 2.56],
    ['stop)', 2.56, 2.88],
  ]);
  // They begin under the last word if they would not be over before the next line.
  assert.deepEqual(behind([word('раз ', 0, 2), word("два (don't stop)", 2, 2.9)]), [
    ['раз ', 0, 2],
    ['два ', 2, 2.9],
    ["(don't ", 2.38, 2.69],
    ['stop)', 2.69, 3],
  ]);
  // What is in brackets does not take the time of the words behind it.
  assert.deepEqual(behind([word('раз (эй, эй), на-на ', 0, 1), word('два', 1.6, 2)]), [
    ['раз ', 0, 1],
    ['(эй, ', 1, 1.2],
    ['эй), ', 1.2, 1.4],
    ['на-на ', 1, 1.31],
    ['два', 1.6, 2],
  ]);
  // Words that were not heard have no room: they share the time of the one before them.
  assert.deepEqual(behind([word('дай на — ', 0, 1), word('сто', 1, 2)]), [
    ['дай ', 0, 0.56],
    ['на — ', 0.56, 1],
    ['сто', 1, 2],
  ]);
  // An echo before the line stands alone, without a length.
  assert.deepEqual(behind([word('(эй) ', 0, 0), word('раз', 0, 1)]), [
    ['(эй) ', 0, 0.2],
    ['раз', 0, 1],
  ]);
});

test('of word times that anyone can add only those of words nobody heard are taken', () => {
  const own = [word('раз ', 0, 0.9), word('два ', 0.9, 1.2), word('(эй)', 1.6, 1.9)];
  const synced = [{ time: 10, text: 'раз два (эй)', words: own }];
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [placed(12.1, [word('раз ', 0, 0.5), word('два (эй)', 0.5, 1)], 12)],
    again: [],
  };
  const of = (source: 'lrclib' | 'lyricsplus') => {
    const text = { synced, plain: null, source };
    const [line] = heardLines(sungLines(text), place, text);
    return [line.time, line.words?.map(({ start }) => Number(start.toFixed(2)))];
  };
  assert.deepEqual(of('lrclib'), [12.1, [0, 0.5, 1.5]]);
  assert.deepEqual(of('lyricsplus'), [12, [0, 0.9, 1.6]]);
});

test('a line that was not heard waits for its turn between its neighbours', () => {
  const at = (lines: VoicePlace['lines'], echo = '') => {
    const synced = lines.map((heard, i) => ({
      time: heard?.byText ?? 0,
      text: `строка ${i}${i === 1 ? echo : ''}`,
    }));
    const text = { synced, plain: null };
    const place: VoicePlace = { text: 0, pace: 1, lines, again: [] };
    return heardLines(sungLines(text), place, text).map((l) => [l.text, +l.time.toFixed(2)]);
  };
  const long = [word('слово', 0, 1.25)];
  // The line above is still sung at the time of the text.
  assert.deepEqual(at([placed(11.9, long, 11.6), placed(12.5, []), placed(14.1, long)]), [
    ['строка 0', 11.9],
    ['строка 1', 12.9],
    ['строка 2', 14.1],
  ]);
  // The line above is heard later than the text puts this one.
  assert.deepEqual(at([placed(12, long, 11.2), placed(11.9, []), placed(13.1, long)]), [
    ['строка 0', 12],
    ['строка 1', 12.9],
    ['строка 2', 13.1],
  ]);
  // The line below is heard earlier than the text puts this one.
  assert.deepEqual(at([placed(8, long), placed(12.5, []), placed(12.2, long, 12.9)]), [
    ['строка 0', 8],
    ['строка 1', 11.8],
    ['строка 2', 12.2],
  ]);
  // The text puts it so late that it would only flash before the line below.
  assert.deepEqual(at([placed(7, long), placed(9.9, []), placed(10, long)]), [
    ['строка 0', 7],
    ['строка 1', 9.7],
    ['строка 2', 10],
  ]);
  // A long echo does not make it come earlier, it goes on over the next line.
  const echo = ' (снова и снова, снова и снова)';
  assert.deepEqual(at([placed(7, long), placed(9.9, []), placed(10, long)], echo), [
    ['строка 0', 7],
    [`строка 1${echo}`, 9.7],
    ['строка 2', 10],
  ]);
  // Several of them share what is left, and none stands where it would have no time at all.
  assert.deepEqual(at([placed(12, long, 11), placed(12, []), placed(13, []), placed(14, long)]), [
    ['строка 0', 12],
    ['строка 1', 13],
    ['строка 2', 13.5],
    ['строка 3', 14],
  ]);
  // Where nothing is in the way, the time of the text stands.
  assert.deepEqual(at([placed(5, long), placed(8, []), placed(10, long)]), [
    ['строка 0', 5],
    ['строка 1', 8],
    ['строка 2', 10],
  ]);
});

test('lines with their own word times stay in order when a neighbour is heard aside', () => {
  const own = [word('слово', 0, 0.5)];
  const synced = [11.2, 11.9, 13].map((time, i) => ({ time, text: `строка ${i}`, words: own }));
  const text = { synced, plain: null };
  const place: VoicePlace = {
    text: 0,
    pace: 1,
    lines: [placed(12, own, 11.2), placed(11.9, []), placed(13, own)],
    again: [],
  };
  assert.deepEqual(
    heardLines(sungLines(text), place, text).map((l) => l.time),
    [11.2, 11.9, 13],
  );
});
