import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('moving parts of the icons turn around a place of their own', () => {
  // The kit measures an origin inside the part; grid coordinates threw the parts out of the icon.
  const source = readFileSync(new URL('../ice-extra.ts', import.meta.url), 'utf8');
  for (const [, origin] of source.matchAll(/origin: '([^']+)'/g))
    assert.doesNotMatch(origin, /px/, origin);
});
