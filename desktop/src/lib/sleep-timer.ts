import { create } from 'zustand';
import { usePlayerStore } from '../stores/player';

interface SleepTimerState {
  /** Unix timestamp (ms) when playback should pause. Null = inactive. */
  endsAt: number | null;
  /** Stop after current track finishes (instead of a fixed time). */
  afterTrack: boolean;

  set: (minutes: number) => void;
  setAfterTrack: () => void;
  cancel: () => void;
}

export const useSleepTimer = create<SleepTimerState>()((set) => ({
  endsAt: null,
  afterTrack: false,

  set: (minutes: number) => {
    set({ endsAt: Date.now() + minutes * 60 * 1000, afterTrack: false });
  },

  setAfterTrack: () => {
    set({ endsAt: null, afterTrack: true });
  },

  cancel: () => {
    set({ endsAt: null, afterTrack: false });
  },
}));

/** Returns remaining seconds, or null when inactive. */
export function getSleepTimerRemaining(): number | null {
  const { endsAt, afterTrack } = useSleepTimer.getState();
  if (afterTrack) return null; // shown separately
  if (!endsAt) return null;
  return Math.max(0, Math.floor((endsAt - Date.now()) / 1000));
}

// ── Tick: check timer every second ────────────────────────────

let tickId: ReturnType<typeof setInterval> | null = null;

function checkTimer() {
  const { endsAt, afterTrack, cancel } = useSleepTimer.getState();

  if (!afterTrack && endsAt !== null && Date.now() >= endsAt) {
    cancel();
    usePlayerStore.getState().pause();
  }
}

/** Consume this one-shot before changing the player; its subscriptions run synchronously. */
export function pauseAfterTrack(): boolean {
  const { afterTrack, cancel } = useSleepTimer.getState();
  if (!afterTrack) return false;
  cancel();
  usePlayerStore.getState().pause();
  return true;
}

export function initSleepTimer() {
  if (tickId !== null) return;
  tickId = setInterval(checkTimer, 1000);

  // Manual skips can move to another occurrence of the very same song.
  usePlayerStore.subscribe((state, previous) => {
    if (!previous.currentTrack) return;
    if (
      state.currentTrack?.urn !== previous.currentTrack.urn ||
      (state.queue === previous.queue && state.queueIndex !== previous.queueIndex)
    ) {
      pauseAfterTrack();
    }
  });
}
