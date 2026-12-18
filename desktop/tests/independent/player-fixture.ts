import { registerHooks } from 'node:module';
import type { Track } from '../../src/stores/player.ts';

// Real store, actions and subscriptions. Replace only the host persistence boundary;
// Node must never read a user's WebView profile or invoke native file APIs in these tests.
const playerUrl = new URL('../../src/stores/player.ts', import.meta.url).href;
const timerUrl = new URL('../../src/lib/sleep-timer.ts', import.meta.url).href;
const storageUrl = new URL('./volatile-storage.ts', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === playerUrl && specifier === '../lib/tauri-storage')
      return { url: storageUrl, shortCircuit: true };
    if (context.parentURL === timerUrl && specifier === '../stores/player')
      return { url: playerUrl, shortCircuit: true };
    return next(specifier, context);
  },
});
export const { usePlayerStore: player } = await import('../../src/stores/player.ts');
export function resetPlayer() {
  player.setState(player.getInitialState(), true);
}
export function song(id: number): Track {
  return {
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `Demo ${id}`,
    duration: 60_000,
    artwork_url: null,
    user: { id: 1, urn: 'synthetic:artist:1', username: 'Demo', avatar_url: '', permalink_url: '' },
  };
}
