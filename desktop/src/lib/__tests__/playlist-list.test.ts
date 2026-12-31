import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Track } from '../../stores/player';
import {
  changesOf,
  copiesIn,
  mergeOrder,
  movePlaces,
  type PlaylistDraft,
  placesOf,
  reorder,
  withTrack,
} from '../playlist-list.ts';

const song = (urn: string, title = urn, artist = 'A', duration = 200_000) =>
  ({ urn, title, duration, user: { username: artist } }) as Track;
const artistOf = (track: Track) => track.user.username;
const urns = (places: { track: Track }[]) => places.map((p) => p.track.urn).join('');

test('a song that the page did not show keeps its place when the list is saved', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], ['c', 'a'], ['a', 'x', 'b', 'c']), ['c', 'a', 'x']);
  assert.deepEqual(mergeOrder(['b'], ['b', 'n'], ['x', 'b']), ['x', 'b', 'n']);
});

test('changes made on another device meanwhile are kept', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], ['b', 'a', 'c'], ['a', 'c', 'd']), ['a', 'c', 'd']);
});

test('of two equal songs one can be removed', () => {
  assert.deepEqual(mergeOrder(['a', 'a', 'b'], ['a', 'b'], ['a', 'a', 'b']), ['a', 'b']);
  assert.deepEqual(mergeOrder(['a'], ['a', 'a'], ['a']), ['a', 'a']);
});

test('picked songs move together and land where they were dropped', () => {
  const list = placesOf(['a', 'b', 'c', 'd', 'e'].map((urn) => song(urn)));
  const ids = (names: string) => new Set([...names].map((n) => `${n}#0`));
  assert.equal(urns(movePlaces(list, ids('a'), 2)), 'bcade');
  assert.equal(urns(movePlaces(list, ids('e'), 1)), 'aebcd');
  assert.equal(urns(movePlaces(list, ids('ac'), 4)), 'bdeac');
  assert.equal(urns(movePlaces(list, ids('bd'), 0)), 'bdace');
});

test('copies are the same upload or the same song of the same length', () => {
  const list = placesOf([
    song('a', 'Night'),
    song('b', 'NIGHT!', 'a', 201_000),
    song('c', 'Night', 'A', 260_000),
    song('a', 'Night'),
    song('d', 'Night', 'Other'),
  ]);
  assert.deepEqual([...copiesIn(list, artistOf)], ['b#0', 'a#1']);
});

test('orders sort a copy of the list', () => {
  const list = placesOf([song('b', 'Track 10'), song('a', 'Track 9')]);
  assert.equal(urns(reorder(list, 'title', artistOf)), 'ab');
  assert.equal(urns(reorder(list, 'reverse', artistOf)), 'ab');
  assert.equal(urns(reorder(list, 'shuffle', artistOf, () => 0)), 'ab');
  assert.equal(urns(list), 'ba');
});

test('a draft tells what is new in it, and nothing when all is as it was', () => {
  const places = placesOf([song('a'), song('b'), song('c')]);
  const from: PlaylistDraft = {
    title: 'Night',
    description: '',
    sharing: 'public',
    cover: null,
    places,
  };
  assert.equal(changesOf(from, { ...from, places: [...places] }), null);
  const added = withTrack(places.slice(1), song('d'));
  assert.deepEqual(changesOf(from, { ...from, title: 'Day', places: added }), {
    added: 1,
    removed: 1,
    moved: false,
    fields: ['title'],
  });
  const turned = changesOf(from, { ...from, places: [...places].reverse() });
  assert.deepEqual([turned?.moved, turned?.added], [true, 0]);
  const twice = withTrack(places, song('a'));
  assert.equal(twice[3].id, 'a#1');
});

test('songs hidden from the page stay after their neighbour, in their order', () => {
  // Two hidden ones in a row, one at the very beginning and one at the end.
  assert.deepEqual(mergeOrder(['a', 'b'], ['b', 'a'], ['h', 'a', 'x', 'y', 'b', 'z']), [
    'h',
    'b',
    'z',
    'a',
    'x',
    'y',
  ]);
  // Their neighbour was removed: they go to the one before it, or to the beginning.
  assert.deepEqual(mergeOrder(['a', 'b'], ['a'], ['a', 'b', 'x']), ['a', 'x']);
  assert.deepEqual(mergeOrder(['a', 'b'], ['b'], ['a', 'x', 'b']), ['x', 'b']);
  assert.deepEqual(mergeOrder(['a'], [], ['a', 'x']), ['x']);
  // A hidden copy of a song that is shown.
  assert.deepEqual(mergeOrder(['a', 'b'], ['b', 'a'], ['a', 'b', 'a']), ['b', 'a', 'a']);
  assert.deepEqual(mergeOrder([], [], []), []);
  assert.deepEqual(mergeOrder([], ['n'], ['a']), ['a', 'n']);
});

test('nothing is lost and nothing appears by itself, whatever is moved', () => {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  const sorted = (list: string[]) => [...list].sort().join();
  for (let round = 0; round < 300; round++) {
    const theirs = Array.from({ length: random(9) }, () => 'abcdef'[random(6)]);
    const base = theirs.filter(() => random(4) > 0);
    const mine = base
      .map((urn) => ({ urn, at: random(100) }))
      .sort((a, b) => a.at - b.at)
      .map(({ urn }) => urn);
    const merged = mergeOrder(base, mine, theirs);
    assert.equal(sorted(merged), sorted(theirs), `${base} | ${mine} | ${theirs}`);
  }
});

test('every order of a list', () => {
  const at = (urn: string, title: string, artist: string, duration: number, created_at?: string) =>
    ({ ...song(urn, title, artist, duration), created_at }) as Track;
  const list = placesOf([
    at('a', 'Beta', 'Zoe', 300, '2020-01-01T00:00:00Z'),
    at('b', 'alpha', 'mara', 100, '2024-01-01T00:00:00Z'),
    at('c', 'Gamma', 'Bo', 200),
    at('d', 'alpha', 'Bo', 100, '2022-01-01T00:00:00Z'),
  ]);
  const order = (kind: Parameters<typeof reorder>[1], random?: () => number) =>
    urns(reorder(list, kind, artistOf, random));
  assert.equal(order('title'), 'bdac');
  assert.equal(order('artist'), 'cdba');
  assert.equal(order('shortest'), 'bdca');
  // A song without a date goes last.
  assert.equal(order('newest'), 'bdac');
  assert.equal(order('reverse'), 'dcba');
  assert.equal(
    order('shuffle', () => 0.999),
    'abcd',
  );
  const shuffled = new Set(Array.from({ length: 60 }, () => order('shuffle')));
  assert.ok(shuffled.size > 5);
  for (const one of shuffled) assert.equal([...one].sort().join(''), 'abcd');
  assert.equal(urns(list), 'abcd');
});

test('a copy is as long as the song to three seconds', () => {
  const copies = (...lengths: number[]) =>
    [
      ...copiesIn(placesOf(lengths.map((ms, i) => song(`${i}`, 'Night', 'A', ms))), artistOf),
    ].join();
  assert.equal(copies(200_000, 203_000), '1#0');
  assert.equal(copies(200_000, 203_001), '');
  // Every copy is measured by a song that stays, not by another copy.
  assert.equal(copies(200_000, 203_000, 206_000), '1#0');
  assert.equal(copies(200_000, 260_000, 258_000), '2#0');
  // The same upload is a copy whatever it is called now.
  const renamed = placesOf([song('a', 'Night'), song('a', 'Day'), song('a', 'Noon')]);
  assert.deepEqual([...copiesIn(renamed, artistOf)], ['a#1', 'a#2']);
  assert.equal(copiesIn([], artistOf).size, 0);
});

test('a song dropped where it was stays there, and copies move apart', () => {
  const list = placesOf(['a', 'b', 'a'].map((urn) => song(urn)));
  assert.equal(urns(movePlaces(list, new Set(['b#0']), 1)), 'aba');
  assert.equal(movePlaces(list, new Set(['a#1']), 0)[0].id, 'a#1');
  assert.equal(urns(movePlaces(list, new Set(), 2)), 'aba');
  assert.equal(urns(movePlaces(list, new Set(['a#0', 'b#0', 'a#1']), 1)), 'aba');
});

test('a draft notices every field, a removed copy and a song put into the middle', () => {
  const places = placesOf([song('a'), song('b'), song('a')]);
  const from: PlaylistDraft = {
    title: 'Night',
    description: '',
    sharing: 'public',
    cover: null,
    places,
  };
  assert.deepEqual(
    changesOf(from, { ...from, description: 'x', sharing: 'private', cover: 'data:' })?.fields,
    ['description', 'sharing', 'cover'],
  );
  assert.deepEqual(changesOf(from, { ...from, places: places.slice(0, 2) }), {
    added: 0,
    removed: 1,
    moved: false,
    fields: [],
  });
  const added = withTrack(places, song('n'));
  assert.equal(changesOf(from, { ...from, places: added })?.moved, false);
  const up = [added[3], ...places];
  assert.equal(changesOf(from, { ...from, places: up })?.moved, true);
  // The free number is taken, not the next one.
  assert.equal(withTrack([places[2]], song('a'))[1].id, 'a#0');
});
