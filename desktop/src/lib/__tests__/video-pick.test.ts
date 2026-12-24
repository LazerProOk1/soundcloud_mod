import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickVideo, type TrackVideo, videoSources } from '../video-pick.ts';

const video = (kind: string): TrackVideo => ({
  kind,
  url: `https://storage.scnative.dev/video/1-${kind}.mp4`,
  offsetMs: 0,
  loop: kind !== 'clip',
});
const all = [video('generated'), video('loop'), video('clip')];

test('a clip goes before a loop, a loop before a generated one', () => {
  assert.equal(pickVideo(all, [])?.kind, 'clip');
  assert.equal(pickVideo(all.slice(0, 2), [])?.kind, 'loop');
});

test('a kind that failed falls through to the next one', () => {
  assert.equal(pickVideo(all, ['clip'])?.kind, 'loop');
  assert.equal(pickVideo(all, ['clip', 'loop', 'generated']), null);
});

test('no videos, or only kinds this version does not know, means the cover', () => {
  assert.equal(pickVideo(undefined, []), null);
  assert.equal(pickVideo([], []), null);
  assert.equal(pickVideo([video('hologram')], []), null);
});

test('mirrors are tried before the address the server gave', () => {
  assert.deepEqual(
    videoSources('https://a.dev/video/1-1.mp4', ['https://b.space', 'https://a.dev']),
    ['https://b.space/video/1-1.mp4', 'https://a.dev/video/1-1.mp4'],
  );
});
