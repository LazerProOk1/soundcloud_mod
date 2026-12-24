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
