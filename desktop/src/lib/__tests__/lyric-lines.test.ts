import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutAtBrackets, layOutLyrics, nameSingers, retimeLyrics } from '../lyric-lines.ts';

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

test('parts of a line are lit one after another within its time', () => {
  const [item] = layOutLyrics([line(0, 'раз два (три) четыре'), line(2, 'дальше')], true);
  assert.equal(item.lead.text, 'раз два четыре');
  assert.ok(item.behind[0].start > 0 && item.behind[0].end < item.lead.end);
  assert.ok(item.lead.end <= 2);
  assert.deepEqual(item.lead.words, []);
});

test('words in brackets sound over the line, not after it', () => {
  const at = (text: string) => {
    const [item] = layOutLyrics([line(0, text), line(4, 'дальше')], true);
    const [echo] = item.behind;
    assert.equal(item.lead.start, 0);
    assert.ok(echo.start < item.lead.end && echo.end <= item.lead.end + 1e-9, text);
    return { echo, lead: item.lead };
  };
  const last = at('я помню каждую деталь (а, а, а, а-а)');
  assert.ok(last.echo.start > 0);
  assert.equal(last.echo.end, last.lead.end);
  // One that stands before the line starts together with it.
  assert.equal(at('(эй) я помню каждую деталь').echo.start, 0);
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
