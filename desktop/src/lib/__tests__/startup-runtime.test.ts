import assert from 'node:assert/strict';
import test from 'node:test';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { startupStep, waitForHydration } from '../startup-runtime.ts';

test('a malformed store cannot leave bootstrap pending forever or overwrite the saved data', async () => {
  let writes = 0;
  const store = createStore(
    persist(() => ({ value: 'default' }), {
      name: 'synthetic-data',
      storage: createJSONStorage(() => ({
        getItem: async () => '!',
        setItem() {
          writes++;
        },
        removeItem() {
          writes++;
        },
      })),
    }),
  );
  await assert.rejects(waitForHydration(store.persist, 'settings', 12), /settings/);
  assert.equal(writes, 0);
});

test('awaits the actual store, does not re-read it and disposes pending listeners', async () => {
  const handlers = new Set<() => void>();
  let ready = false;
  const store = {
    hasHydrated: () => ready,
    onFinishHydration(fn: () => void) {
      handlers.add(fn);
      return () => {
        handlers.delete(fn);
      };
    },
  };
  const result = waitForHydration(store, 'session', 300);
  assert.equal(handlers.size, 1);
  ready = true;
  for (const fn of handlers) fn();
  await result;
  assert.equal(handlers.size, 0);
  await waitForHydration(store, 'session', 300);
  assert.equal(handlers.size, 0);
  ready = false;
  await assert.rejects(waitForHydration(store, 'saved state', 8), /saved state/);
  assert.equal(handlers.size, 0);
});

test('native IPC timeout rejects even if the command never resolves; late success cannot resume launch', async () => {
  let late: (s: string) => void = () => {};
  const pending = new Promise<string>((resolve) => {
    late = resolve;
  });
  let rendered = 0;
  const result = startupStep('native services', pending, 12).then(() => {
    rendered++;
  });
  await assert.rejects(result, /native services/);
  late('done');
  await pending;
  assert.equal(rendered, 0);
  assert.equal(await startupStep('ready', Promise.resolve(7), 12), 7);
});
