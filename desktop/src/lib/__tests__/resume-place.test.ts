import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePlace, placeWorthKeeping } from '../resume-place.ts';

test('a place in the middle of a song is kept, the edges begin anew', () => {
  assert.equal(placeWorthKeeping(95.7, 200), 95);
  assert.equal(placeWorthKeeping(4, 200), 0);
  assert.equal(placeWorthKeeping(195, 200), 0);
  assert.equal(placeWorthKeeping(95, 0), 95);
  assert.equal(placeWorthKeeping(Number.NaN, 200), 0);
});

test('a broken note is no place at all', () => {
  assert.deepEqual(parsePlace('{"urn":"soundcloud:tracks:1","at":95}'), {
    urn: 'soundcloud:tracks:1',
    at: 95,
  });
  for (const raw of [null, '', 'null', '{"urn":1,"at":95}', '{"urn":"a","at":0}', '[]'])
    assert.equal(parsePlace(raw), null);
});
