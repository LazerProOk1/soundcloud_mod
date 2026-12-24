import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the standard backdrop-filter stands after the prefixed one', () => {
  const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
  // The release build keeps only the last of the two. With the prefixed one last, WebView2 and
  // WebKitGTK get no blur at all, while the dev build looks right.
  const wrong = css.match(/[^-]backdrop-filter:[^;]+;\s*-webkit-backdrop-filter:/g) ?? [];
  assert.deepEqual(wrong, []);
});
