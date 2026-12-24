import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Track } from '../../stores/player.ts';
import {
  idsOfArtist,
  idsOfTrack,
  isTrackBlocked,
  pageOfArtist,
  readBlocked,
  withoutArtist,
} from '../blocked-artists.ts';

const track = (user: string, artist?: { id: string; sc_user_id?: string }) =>
  ({ user: { urn: user }, enrichment: artist && { primary_artist: artist } }) as unknown as Track;

const blocked = [{ ids: idsOfArtist('a1', [77]), name: 'Demo' }];

test('an artist is known by the catalogue number and by the account', () => {
  assert.equal(isTrackBlocked(track('soundcloud:users:5', { id: 'a1' }), blocked), true);
  assert.equal(isTrackBlocked(track('soundcloud:users:77'), blocked), true);
  assert.equal(isTrackBlocked(track('soundcloud:users:5'), blocked), false);
});

test('a song of someone else on the account of the blocked one still plays', () => {
  assert.equal(isTrackBlocked(track('soundcloud:users:77', { id: 'b2' }), blocked), false);
  assert.deepEqual(idsOfTrack(track('soundcloud:users:1', { id: 'b2', sc_user_id: '9' })), [
    'artist:b2',
    'soundcloud:users:9',
  ]);
});

test('letting an artist back in takes any of the names', () => {
  assert.deepEqual(withoutArtist(blocked, ['soundcloud:users:77']), []);
  assert.equal(withoutArtist(blocked, ['artist:other']).length, 1);
});

test('the page follows the kind of the name', () => {
  assert.equal(pageOfArtist('artist:a1'), '/artist/a1');
  assert.equal(pageOfArtist('soundcloud:users:77'), '/user/soundcloud%3Ausers%3A77');
});

test('a backup keeps only entries of the right shape', () => {
  assert.deepEqual(readBlocked(undefined), []);
  assert.deepEqual(readBlocked([null, { name: 'x' }, { ids: [1], name: 'y' }]), []);
  assert.deepEqual(readBlocked([{ ids: ['artist:a1'], name: 'Demo' }]), [
    { ids: ['artist:a1'], name: 'Demo', avatar: null },
  ]);
});
