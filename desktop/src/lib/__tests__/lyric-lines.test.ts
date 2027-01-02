import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  arrivals,
  cutAtBrackets,
  layOutLyrics,
  nameSingers,
  retimeLyrics,
} from '../lyric-lines.ts';

const line = (time: number, text: string) => ({ time, text });
const cut = (text: string) => cutAtBrackets(text).map((p) => (p.behind ? `(${p.text})` : p.text));

test('words in brackets are taken out of the line', () => {
  assert.deepEqual(cut('Я иду домой (домой, домой)'), ['Я иду домой', '(домой, домой)']);
  assert.deepEqual(cut('Hey (yeah), come on (oh) now'), [
    'Hey,',
    '(yeah)',
    'come on',
    '(oh)',
    'now',
  ]);
  assert.deepEqual(cut('(Ah-ah)'), ['(Ah-ah)']);
  assert.deepEqual(cut('never closed (oh no'), ['never closed', '(oh no)']);
  assert.deepEqual(cut('opened above) and on'), ['(opened above)', 'and on']);
  assert.deepEqual(cut('Припев (x2)'), ['Припев']);
  assert.deepEqual(cut('...'), []);
});

test('a line of brackets goes under the one before it, unless it is far from it', () => {
  const items = layOutLyrics(
    [line(0, 'one'), line(3, '(echo)'), line(6, 'two'), line(20, '(alone)'), line(24, 'three')],
    true,
  );
  assert.deepEqual(
    items.map((i) => [i.lead.text, i.behind.map((b) => b.text)]),
    [
      ['one', ['echo']],
      ['two', []],
      ['alone', []],
      ['three', []],
    ],
  );
  assert.equal(items[0].behind[0].start, 3);
  assert.equal(items[0].end, 6);
});

test('words in brackets are lit after the words before them, within the time of the line', () => {
  const parts = (text: string) => {
    const [{ lead, behind }] = layOutLyrics([line(0, text), line(4, 'дальше')], true);
    return { lead, echo: behind[0] };
  };
  const last = parts('я помню каждую деталь (а, а, а, а-а)');
  assert.equal(last.echo.start, last.lead.end);
  assert.ok(last.echo.end > last.echo.start && last.echo.end <= 4);
  const inside = parts('раз два (три) четыре');
  assert.equal(inside.lead.text, 'раз два четыре');
  assert.ok(inside.echo.start > 0 && inside.echo.end < inside.lead.end);
  assert.deepEqual(inside.lead.words, []);
  const first = parts('(эй) я помню каждую деталь');
  assert.equal(first.echo.start, 0);
  assert.equal(first.lead.start, first.echo.end);
});

test('the words of a line stay apart where a bracket was between them', () => {
  const words = [
    { text: 'раз ', start: 0, end: 0.5 },
    { text: 'два', start: 0.5, end: 1 },
  ];
  const [, item] = layOutLyrics(
    [{ ...line(0, 'раз два'), words }, line(4, 'три (эй) четыре'), line(8, 'пять')],
    true,
  );
  assert.deepEqual(
    item.lead.words.map((word) => word.space),
    [true, false],
  );
  assert.ok(item.lead.words[1].start >= item.behind[0].end);
});

test('word times stay with their words on both sides of a bracket', () => {
  const words = [
    { text: 'go ', start: 0, end: 0.5 },
    { text: 'home ', start: 0.5, end: 1 },
    { text: '(go ', start: 1, end: 1.5 },
    { text: 'home)', start: 1.5, end: 2 },
  ];
  const timed = { ...line(0, 'go home (go home)'), words };
  const [item] = layOutLyrics([timed], true);
  assert.equal(item.lead.text, 'go home');
  assert.equal(item.behind[0].text, 'go home');
  assert.deepEqual([item.behind[0].start, item.behind[0].end], [1, 2]);
  assert.equal(item.behind[0].words.length, 2);
  assert.deepEqual(layOutLyrics([timed], false)[0].lead.words, []);
});

test('a text goes either by words or by lines, never by both', () => {
  const words = [
    { text: 'раз ', start: 0, end: 0.5 },
    { text: 'два', start: 0.5, end: 1 },
  ];
  const lines = [{ ...line(0, 'раз два'), words }, line(4, 'три четыре (пять)'), line(8, 'шесть')];
  const parts = (byWord: boolean) =>
    layOutLyrics(lines, byWord).flatMap((item) => [item.lead, ...item.behind]);
  assert.deepEqual(
    parts(true).map((part) => part.words.length),
    [2, 2, 1, 1],
  );
  // As fast as the line whose words are known, not till the next line.
  const { lead } = layOutLyrics(lines, true)[1];
  assert.ok(lead.end < 2 && lead.words[1].start > 0.4);
  assert.ok(parts(false).every((part) => !part.words.length));
  assert.ok(layOutLyrics(lines.slice(1), true).every((item) => !item.lead.words.length));
});

test('the first singer stands left, the others right, everyone together left', () => {
  const sides = (...texts: string[]) =>
    layOutLyrics(
      texts.map((text, i) => line(i, text)),
      true,
    ).map((i) => [i.lead.text, i.side]);
  assert.deepEqual(sides('F: one', 'M: two', 'D: three'), [
    ['one', 'left'],
    ['two', 'right'],
    ['three', 'left'],
  ]);
  assert.deepEqual(
    sides('start', '[Verse: Ann]', 'one', '[Hook: Bob]', 'two', '[Outro]', 'three'),
    [
      ['start', 'left'],
      ['one', 'left'],
      ['two', 'right'],
      ['three', 'right'],
    ],
  );
  assert.ok(sides('[Verse: Ann]', 'one', 'two').every(([, side]) => side === 'left'));
});

test('singers come from the section titles of another text of the same song', () => {
  const lines = [line(0, 'Первая строка'), line(1, 'вторая, строка!'), line(2, 'третья строка')];
  const sections = '[Куплет 1: Аня]\nПервая строка\nВторая строка\n\n[Припев: Боб]\nТретья строка';
  assert.deepEqual(
    nameSingers(lines, sections).map((l) => l.singer),
    ['Аня', 'Аня', 'Боб'],
  );
  assert.equal(nameSingers(lines, '[Verse: Ann]\nsomething\nelse\nentirely'), lines);
  assert.equal(nameSingers(lines, 'Первая строка'), lines);
});

test('breaks get their own item', () => {
  const items = layOutLyrics([line(5, 'one'), line(8, ''), line(14, 'two'), line(16, '')], true);
  assert.deepEqual(
    items.map((i) => [i.gap, i.time]),
    [
      [true, 0],
      [false, 5],
      [true, 8],
      [false, 14],
    ],
  );
});

test('retimed lines keep their words in step', () => {
  const [moved] = retimeLyrics(
    [{ ...line(10, 'a'), words: [{ text: 'a', start: 1, end: 2 }] }],
    4,
    0.5,
  );
  assert.equal(moved.time, 9);
  assert.deepEqual(moved.words, [{ text: 'a', start: 0.5, end: 1 }]);
});

test('another voice inside a line goes under it and leaves it the light', () => {
  const words = (...at: number[]) =>
    at.map((start, i) => ({ text: `слово${i} `, start, end: start + 0.5 }));
  const items = layOutLyrics(
    [
      { time: 16, text: 'дальше', words: words(0) },
      { time: 10, text: 'длинная строка', words: words(0, 1, 2, 3, 5) },
      { time: 12, text: 'второй голос', words: words(0, 0.3) },
      // Here the line above only holds its last word.
      { time: 15.1, text: 'своя строка', words: words(0) },
    ],
    true,
  );
  assert.deepEqual(
    items.filter((i) => !i.gap).map((i) => [i.time, i.end, i.behind.map((b) => b.start)]),
    [
      [10, 15.1, [2]],
      [15.1, 16, []],
      [16, Number.POSITIVE_INFINITY, []],
    ],
  );
});

test('a backing voice that goes on over the next line does not take it under the first one', () => {
  const words = [
    { text: 'первая ', start: 0, end: 0.5 },
    { text: 'строка ', start: 0.5, end: 1 },
    { text: '(ещё ', start: 1, end: 2 },
    { text: 'голос)', start: 2, end: 2.8 },
  ];
  const next = [{ text: 'вторая', start: 0, end: 0.7 }];
  const items = layOutLyrics(
    [
      { time: 1, text: 'первая строка (ещё голос)', words },
      { time: 2.2, text: 'вторая', words: next },
    ],
    true,
  );
  assert.deepEqual(
    items.map((i) => i.time),
    [1, 2.2],
  );
});

test('of two lines with one time both are seen, and the same words only once', () => {
  const items = layOutLyrics(
    [line(1, 'one'), line(1, 'один'), line(4, 'two'), line(4, 'two'), line(8, 'three')],
    false,
  );
  assert.deepEqual(
    items.map((i) => [i.time, i.end, i.lead.text, i.behind.map((b) => b.text)]),
    [
      [1, 4, 'one', ['один']],
      [4, 8, 'two', []],
      [8, Number.POSITIVE_INFINITY, 'three', []],
    ],
  );
  assert.ok(items[0].lead.end > 0.5, 'the line has its own time to be sung');
});

test('a line takes its place before its voice, but not while the one above is sung', () => {
  const line = (time: number, end: number) => ({
    time,
    text: 'word',
    words: [{ text: 'word', start: 0, end }],
  });
  const at = (lines: Parameters<typeof layOutLyrics>[0]) =>
    arrivals(layOutLyrics(lines, true)).map((secs) => Number(secs.toFixed(2)));
  // Room before it, sung to the next line, a break above it.
  assert.deepEqual(at([line(1, 0.5), line(2, 1), line(3, 1)]), [0.7, 1.7, 3]);
  assert.deepEqual(at([line(5, 1)]), [0, 5]);
  const plain = [
    { time: 1, text: 'one' },
    { time: 2, text: 'two' },
  ];
  assert.deepEqual(at(plain), [0.85, 1.85]);
});
