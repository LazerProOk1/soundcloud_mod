import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hexToRgbTriplet } from '../color.ts';
import { coverLight, coverVars, deepHue, lchToHex, NIGHT, rgbToLch } from '../cover-light.ts';

const lch = (hex: string) => rgbToLch(hexToRgbTriplet(hex) ?? [0, 0, 0]);

test('a colour survives the way to OKLCH and back', () => {
  for (const hex of ['#ff5500', '#1f9b8c', '#101016', '#ffffff']) {
    assert.equal(lchToHex(lch(hex)), hex);
  }
});

test('orange and yellow never stay in the muddy hues', () => {
  for (let h = 30; h < 135; h++) assert.ok(deepHue(h) <= 28 || deepHue(h) >= 135, `hue ${h}`);
  assert.equal(deepHue(260), 260);
});

test('nothing playing gives night blue, a grey cover gives colourless light', () => {
  assert.equal(coverLight(null), NIGHT);
  const grey = coverLight({
    dominant: [20, 20, 20],
    secondary: [128, 128, 128],
    tertiary: [240, 240, 240],
  });
  assert.ok(lch(grey.light).c < 0.03);
});

test('ink stays near black and the light takes the most colourful part', () => {
  const light = coverLight({
    dominant: [250, 240, 230],
    secondary: [30, 60, 200],
    tertiary: [20, 18, 30],
  });
  assert.ok(lch(light.ink).l < 0.16);
  assert.ok(Math.abs(lch(light.light).h - lch('#1e3cc8').h) < 6);
  assert.deepEqual(Object.keys(coverVars(light)), [
    '--cover-ink',
    '--cover-deep',
    '--cover-light',
    '--cover-glow',
    '--cover-side',
  ]);
});

test('the second light never repeats the first', () => {
  const one = coverLight({
    dominant: [200, 60, 20],
    secondary: [180, 50, 20],
    tertiary: [40, 12, 8],
  });
  const gap = Math.abs(((lch(one.light).h - lch(one.side).h + 540) % 360) - 180);
  assert.ok(gap > 25, `hues ${gap} apart`);
});
