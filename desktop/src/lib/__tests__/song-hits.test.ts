import assert from 'node:assert/strict';
import test from 'node:test';
import type { Place } from '../lyrics-pick.ts';
import { inOrder, type Song, songsOf, withText } from '../song-hits.ts';

const lines = (words: string, step = 5) =>
  words.split('/').map((text, i) => ({ time: 10 + i * step, text }));
const timed = (words: string, step?: number) => ({ plain: null, synced: lines(words, step) });
const RIVER = 'silver river running/under open windows/carry every morning';
const LANTERN = 'paper lantern burning/over quiet rooftops/nobody remembers';

let id = 0;
const hit = (title: string, artist: string, seconds: number, text: Song['text']) => ({
  id: String(id++),
  title,
  artist,
  seconds,
  text,
});
const names = (songs: Song[]) => songs.map(({ title, artist }) => `${title}, ${artist}`);
const sure: Place = { shift: 0, pace: 1, score: 6, trust: 'sure' };

test('copies of a song are one row, the closest in length stays', () => {
  const songs = songsOf(
    [
      hit('River', 'Нина Лес', 196, timed(RIVER)),
      hit('River', 'нина лес', 124, timed(RIVER)),
      hit('River (Remastered)', 'Nina Les', 125, timed(RIVER)),
      hit('River (Live)', 'Нина Лес', 240, timed(RIVER)),
    ],
    { title: 'river', artist: '', seconds: 123 },
  );
  assert.deepEqual(
    songs.map(({ title, seconds }) => [title, seconds]),
    [
      ['River', 124],
      ['River (Live)', 240],
    ],
  );
});

test('a title is enough, and the artist of the track comes first', () => {
  const hits = [
    hit('River', 'Someone Else', 124, timed(LANTERN)),
    hit('River Deep', 'Other People', 124, timed('one/two/three')),
    hit('River', 'Нина Лес', 180, { plain: 'silver river running', synced: null }),
    hit('Something', 'River', 124, timed('four/five/six')),
  ];
  assert.deepEqual(names(songsOf(hits, { title: 'River', artist: '', seconds: 124 })), [
    'River, Someone Else',
    'River Deep, Other People',
    'River, Нина Лес',
  ]);
  const own = songsOf(hits, { title: 'River', artist: 'Нина', seconds: 124 });
  assert.equal(names(own)[0], 'River, Нина Лес');
  assert.deepEqual(
    own.map((song) => song.own),
    [true, false, false],
  );
});

test('entries of another name are shown only when there are no better ones', () => {
  const hits = [hit('Something', 'River', 124, timed(RIVER))];
  assert.equal(songsOf(hits, { title: 'River', artist: '' }).length, 1);
});

test('the voice goes before the length, a chance likeness not before the artist', () => {
  const wanted = { title: 'River', artist: 'Нина Лес', seconds: 124 };
  const songs = songsOf(
    [
      hit('River', 'Нина Лес', 124, timed(RIVER)),
      hit('River', 'Someone Else', 124, timed(LANTERN)),
      hit('River', 'Third Band', 300, timed('one/two/three')),
    ],
    wanted,
  );
  const heard = (trust: Place['trust'], at: number) =>
    names(
      inOrder(
        songs.map((song, i) => (i === at ? { ...song, place: { ...sure, trust } } : song)),
        wanted,
      ),
    )[0];
  assert.equal(heard('sure', 2), 'River, Third Band');
  assert.equal(heard('likely', 2), 'River, Нина Лес');
  assert.equal(heard('guess', 1), 'River, Нина Лес');
});

test('a richer text takes the place of the same words, other words are one more song', () => {
  const [song] = songsOf([hit('River', 'Нина Лес', 124, timed(RIVER))], {
    title: 'River',
    artist: '',
  });
  const words = {
    plain: null,
    synced: lines(RIVER).map((line) => ({ ...line, words: [{ start: 0 }] })),
  };
  const better = withText([{ ...song, place: sure }], { ...song, text: words });
  assert.equal(better.length, 1);
  assert.equal(better[0].text, words);
  assert.equal(better[0].id, song.id);

  assert.deepEqual(withText([song], { ...song, text: timed(RIVER) }), [song]);
  const more = withText([song], { ...song, text: timed(LANTERN) });
  assert.equal(new Set(more.map((one) => one.id)).size, 2);
});
