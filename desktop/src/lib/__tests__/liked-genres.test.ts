import assert from 'node:assert/strict';
import { test } from 'node:test';
import { likedGenres } from '../liked-genres.ts';

const liked = (genre?: string, artwork_url: string | null = null) => ({ genre, artwork_url });

test('likedGenres joins the spellings and leaves out what was liked once', () => {
  const tracks = [liked('Rap', 'a'), liked('rap ', 'a'), liked('RAP', 'b'), liked('Rock'), liked()];
  assert.deepEqual(likedGenres(tracks, 6), [{ name: 'Rap', count: 3, covers: ['a', 'b'] }]);
});

test('likedGenres puts the most liked first and keeps to the limit', () => {
  const tracks = [liked('Lo-fi'), liked('Lo-fi'), liked('Phonk'), liked('Phonk'), liked('Phonk')];
  assert.deepEqual(
    likedGenres(tracks, 1).map((genre) => genre.name),
    ['Phonk'],
  );
});
