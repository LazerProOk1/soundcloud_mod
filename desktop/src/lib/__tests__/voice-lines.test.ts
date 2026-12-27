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
    lines: [placed(10, [word('first line here', 0, 2)]), placed(20, [word('second line', 0, 1)])],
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
