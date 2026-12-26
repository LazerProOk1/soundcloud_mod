import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** What lies on the disk, and what the page listens to. */
const disk = {
  files: {} as Record<string, { path: string }>,
  finish: () => {},
  lookAgain: () => {},
};
Object.assign(globalThis, { cacheKindDisk: disk, window: { __TAURI_INTERNALS__: {} } });

const modules: Record<string, string> = {
  './cache': `export const listCachedUrns = async () => Object.keys(cacheKindDisk.files);
    export const getCacheInfos = async () => cacheKindDisk.files;`,
  '@tauri-apps/api/event': `export const listen = async (_, cb) => {
      cacheKindDisk.finish = () => cb({ payload: { phase: 'done', failed: 0 } });
    };`,
  // Only the part of the hook that a button with this version relies on.
  react: `export const useState = () => [], useEffect = () => {};
    export const useSyncExternalStore = (subscribe) => subscribe(() => cacheKindDisk.lookAgain());`,
};
registerHooks({
  resolve: (specifier, context, next) => {
    if (!context.parentURL?.endsWith('/cache-kind.ts')) return next(specifier, context);
    if (Object.hasOwn(modules, specifier)) return { url: `disk:${specifier}`, shortCircuit: true };
    return next(`${specifier}.ts`, context);
  },
  load: (url, context, next) =>
    url.startsWith('disk:')
      ? { format: 'module', shortCircuit: true, source: modules[url.slice(5)] }
      : next(url, context),
});
const { countNotProtected, useCacheKindsVersion } = await import('../cache-kind.ts');

test('whoever looks again after a download already sees the new files', async () => {
  const counted = new Promise<number>((resolve) => {
    disk.lookAgain = () => resolve(countNotProtected(['a', 'b']));
  });
  useCacheKindsVersion();
  await new Promise((resolve) => setImmediate(resolve));
  disk.files = { a: { path: '/audio_liked/a' }, b: { path: '/audio_liked/b' } };
  disk.finish();
  assert.equal(await counted, 0);
});
