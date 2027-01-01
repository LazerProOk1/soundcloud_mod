/** Whether there is a new version, and not knowing it, which is no reason to say "the latest". */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { app, Refusal, startApp } from './fixtures/app.ts';

let running: Awaited<ReturnType<typeof startApp>>;
let check: typeof import('../update-check.ts')['checkForAppUpdate'];

before(async () => {
  Object.assign(globalThis, { window: { __TAURI_INTERNALS__: {} } });
  running = await startApp({
    '@tauri-apps/plugin-updater': 'export const check=async()=>null',
  });
  ({ checkForAppUpdate: check } = await running.load<typeof import('../update-check.ts')>(
    '/src/lib/update-check.ts',
  ));
});
after(() => running?.close());

test('a newer release is found, the one that runs is not offered', async () => {
  app.answer = () => ({ tag_name: 'v0.0.1' });
  assert.equal((await check())?.tag_name, 'v0.0.1');
  app.answer = () => ({ tag_name: 'v0.0.0' });
  assert.equal(await check(), null);
});

test('a check that did not work out does not pass for "no new version"', async () => {
  app.answer = () => {
    throw new TypeError('no connection');
  };
  await assert.rejects(check());
  // GitHub answers so after too many questions from one address.
  app.answer = () => {
    throw new Refusal(403);
  };
  await assert.rejects(check());
  // The sign-in page of a public network, or anything else that is not GitHub.
  app.answer = () => ({});
  await assert.rejects(check());
});
