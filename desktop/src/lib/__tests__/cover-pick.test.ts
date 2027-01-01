import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverOf } from '../cover-pick.ts';

const song = (artistName: string, trackName: string, seconds: number) => ({
  artistName,
  trackName,
  trackTimeMillis: seconds * 1000,
  artworkUrl100: `${artistName}/${trackName}/100x100bb.jpg`,
});

test('a cut of a song has the cover of the song', () => {
  const found = [
    song('Music Flow', 'Dai Dai - Shakira', 170),
    song('Shakira & Burna', 'Dai Dai', 223),
  ];
  const asked = { artist: 'Shakira', title: 'DAI DAI', seconds: 139.7 };
  assert.equal(coverOf(asked, found), 'Shakira & Burna/Dai Dai/600x600bb.jpg');
  assert.equal(coverOf({ ...asked, artist: 'Somebody' }, found), null);
});

test('a song nobody knows the artist of is told by its title and its length', () => {
  const found = [
    song('Arsenium', 'Porque Te Amo', 198),
    song('Sati Kazanova & Arsenium', 'До рассвета', 197),
  ];
  const asked = { title: 'Сати Казанова И Arsenium До Рассвета', seconds: 198.3 };
  assert.equal(coverOf(asked, found), 'Sati Kazanova & Arsenium/До рассвета/600x600bb.jpg');
  assert.equal(coverOf(asked, found.slice(0, 1)), null);
});

test('of several songs of that name the closest in length is taken, ten seconds off at most', () => {
  const asked = { artist: 'Artist', title: 'Song', seconds: 200 };
  const cover = (...seconds: number[]) =>
    coverOf(
      asked,
      seconds.map((length) => song(`Other ${length}`, 'Song', length)),
    )?.split('/')[0];
  assert.equal(cover(209, 193, 206), 'Other 206');
  assert.equal(cover(190), 'Other 190');
  assert.equal(cover(210.5), undefined);
});

test('the artist is right, the length is another: a cut of the same song', () => {
  const asked = { artist: 'Artist', title: 'Song', seconds: 200 };
  const found = [song('Other', 'Song', 90), song('Artist', 'Song', 90)];
  assert.equal(coverOf(asked, found), 'Artist/Song/600x600bb.jpg');
  // The name of the song is not there, but the length is, and the artist was asked for.
  assert.equal(coverOf(asked, [song('Artist', 'Another', 200)]), 'Artist/Another/600x600bb.jpg');
});

test('a song without a picture, a length or a name is passed by', () => {
  const asked = { artist: 'Artist', title: 'Song', seconds: 200 };
  const bare = { ...song('Artist', 'Song', 200), artworkUrl100: undefined };
  assert.equal(coverOf(asked, [bare, song('Artist', 'Song', 205)]), 'Artist/Song/600x600bb.jpg');
  assert.equal(coverOf(asked, [bare]), null);
  assert.equal(coverOf(asked, []), null);
  assert.equal(coverOf(asked, [{ artworkUrl100: 'x/100x100bb.jpg' }]), null);
});
