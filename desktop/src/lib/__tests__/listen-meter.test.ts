import assert from 'node:assert/strict';
import test from 'node:test';
import { createListenMeter, loadOpenPlay, saveOpenPlay } from '../listen-meter.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a play is as long as it sounded, pauses are left out', async () => {
  const sent: [string, number][] = [];
  const meter = createListenMeter((id, ms) => sent.push([id, ms]));
  meter.begin(Promise.resolve('a'));
  for (const now of [1000, 1500, 2000, 60_000, 60_400]) meter.tick(now);
  meter.begin(Promise.resolve('b'));
  await settle();
  assert.deepEqual(sent, [['a', 1400]]);
});

test('a play waits for its id, and one without an id or without a sound is not reported', async () => {
  const sent: [string, number][] = [];
  const meter = createListenMeter((id, ms) => sent.push([id, ms]));
  let answer: (id: string) => void = () => {};
  meter.begin(new Promise((resolve) => (answer = resolve)));
  meter.tick(1000);
  meter.tick(1200);
  meter.begin(Promise.resolve(null));
  meter.tick(2000);
  meter.tick(2300);
  meter.begin(Promise.reject(new Error('offline')));
  meter.tick(3000);
  meter.tick(3300);
  meter.begin(Promise.resolve('silent'));
  meter.begin(Promise.resolve('next'));
  answer('late');
  await settle();
  assert.deepEqual(sent, [['late', 200]]);
});

test('a play cut off by the end of the program is known at the next start', async () => {
  const disk = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => disk.get(key) ?? null,
      setItem: (key: string, value: string) => disk.set(key, value),
      removeItem: (key: string) => disk.delete(key),
    },
  });
  const meter = createListenMeter(() => {});
  assert.equal(meter.now(), null);
  meter.begin(Promise.resolve('last'));
  meter.tick(1000);
  assert.equal(meter.now(), null);
  await settle();
  meter.tick(2500);
  saveOpenPlay(meter.now());
  assert.deepEqual(loadOpenPlay(), { id: 'last', ms: 1500 });
  saveOpenPlay(null);
  assert.equal(loadOpenPlay(), null);
  disk.set('sc-open-play', '{"id":5}');
  assert.equal(loadOpenPlay(), null);
});
