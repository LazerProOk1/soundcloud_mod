import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

type FftListener = (bins: readonly number[]) => void;

const listeners = new Set<FftListener>();
let unlisten: UnlistenFn | null = null;
let startPromise: Promise<void> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// Bumped on every stop so a start that is still awaiting can tell it was cancelled.
let bridgeGen = 0;

async function startBridge() {
  if (!isTauriRuntime()) return;
  const gen = bridgeGen;
  try {
    const off = await listen<number[]>('audio:fft', (event) => {
      const bins = event.payload;
      if (!bins || bins.length === 0) return;
      for (const fn of listeners) fn(bins);
    });
    if (gen !== bridgeGen) {
      // Last subscriber left while we were registering — don't leak the listener.
      off();
      return;
    }
    unlisten = off;
    await invoke('audio_set_analyser', { enabled: true });
  } catch {
    // Web preview or audio bridge unavailable — silent no-op
  }
}

function stopBridge() {
  bridgeGen++;
  if (unlisten) {
    unlisten();
    unlisten = null;
  }
  startPromise = null;
  if (isTauriRuntime()) {
    invoke('audio_set_analyser', { enabled: false }).catch(() => {});
  }
}

// A hidden window draws nothing: the sound is not taken apart for it.
if (typeof document !== 'undefined' && isTauriRuntime()) {
  document.addEventListener('visibilitychange', () => {
    if (listeners.size > 0)
      invoke('audio_set_analyser', { enabled: !document.hidden }).catch(() => {});
  });
}

/**
 * Subscribe to Rust 64-bin `audio:fft` stream with reference counting so
 * multiple mounted visualizers never toggle off the analyser prematurely.
 */
export function subscribeAudioFft(listener: FftListener): () => void {
  const wasEmpty = listeners.size === 0;
  listeners.add(listener);

  if (wasEmpty && !startPromise) {
    startPromise = startBridge();
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopBridge();
    }
  };
}
