import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spreadPins, waveformBars, waveformUrl } from '../waveform.ts';

test('silence lies on the ground, the loudest place fills the height', () => {
  const levels = [...Array(100).fill(0), ...Array(100).fill(110), ...Array(100).fill(140)];
  const bars = waveformBars(levels, 30);
  assert.equal(bars.length, 30);
  assert.equal(bars[0], 0);
  assert.equal(bars[29], 1);
  assert.ok(bars[15] > 0.15 && bars[15] < 0.6, String(bars[15]));
});

test('music that is loud all the way still shows its chorus', () => {
  const levels = Array.from({ length: 1800 }, (_, i) => 124 + 6 * Math.sin(i / 60));
  const bars = waveformBars(levels, 200);
  assert.ok(Math.min(...bars) < 0.4, String(Math.min(...bars)));
  assert.equal(Math.max(...bars), 1);
});

test('a level sound, more bars than levels and no sound at all are no error', () => {
  assert.deepEqual(waveformBars([], 10), []);
  assert.deepEqual(waveformBars([0, 0, 0], 3), [0, 0, 0]);
  assert.deepEqual(waveformBars(Array(50).fill(90), 5), [1, 1, 1, 1, 1]);
  assert.deepEqual(waveformBars([90, 90], 4), [1, 1, 1, 1]);
});

test('the levels lie beside the picture', () => {
  assert.equal(
    waveformUrl('http://wave.sndcdn.com/abc_m.png'),
    'https://wave.sndcdn.com/abc_m.json',
  );
  assert.equal(
    waveformUrl('https://wave.sndcdn.com/abc_m.json'),
    'https://wave.sndcdn.com/abc_m.json',
  );
  assert.equal(waveformUrl(undefined), null);
  assert.equal(waveformUrl('file:///etc/x.png'), null);
});

test('pins never cover each other', () => {
  assert.deepEqual(spreadPins([0, 0.01, 0.05, 0.06, 0.2], 0.04), [0, 2, 4]);
  assert.deepEqual(spreadPins([], 0.1), []);
});
