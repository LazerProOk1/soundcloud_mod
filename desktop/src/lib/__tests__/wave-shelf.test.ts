import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@tauri-apps/plugin-fs'
      ? {
          url: 'data:text/javascript,export const BaseDirectory={AppData:1};export const readTextFile=async()=>"{}";export const writeTextFile=async()=>{}',
          shortCircuit: true,
        }
      : next(specifier, context),
});
const { shelve } = await import('../wave-shelf.ts');

const track = (n: number) => ({ urn: `t${n}`, title: `Song ${n}`, description: 'long' }) as never;
const wave = (count: number) => {
  const tracks = Array.from({ length: count }, (_, i) => track(i));
  return { allTracks: tracks, clusters: [{ id: 'wave' as const, tracks }] };
};

test('a kept wave is short and carries no long texts', () => {
  const { data } = shelve({}, 'user', wave(60), 1).user;
  assert.equal(data.allTracks.length, 40);
  assert.equal(data.clusters[0].tracks.length, 40);
  assert.equal(data.allTracks[0].description, undefined);
});

test('a part of the wave with no kept track is left out', () => {
  const data = wave(50);
  data.clusters.push({ id: 'deep' as never, tracks: data.allTracks.slice(45) });
  assert.deepEqual(
    shelve({}, 'user', data, 1).user.data.clusters.map((c) => c.id),
    ['wave'],
  );
});

test('only the latest waves stay', () => {
  let shelf = {};
  for (let i = 0; i < 12; i++) shelf = shelve(shelf, `artist:${i}`, wave(2), i);
  assert.deepEqual(Object.keys(shelf).sort(), [
    'artist:10',
    'artist:11',
    'artist:4',
    'artist:5',
    'artist:6',
    'artist:7',
    'artist:8',
    'artist:9',
  ]);
});
