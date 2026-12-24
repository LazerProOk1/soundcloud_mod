import { invoke } from '@tauri-apps/api/core';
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

// ── The last minute grows quieter ─────────────────────────────

export const SLEEP_FADE_MS = 60_000;
/** The steps of the volume are too small to be heard one by one. */
const FADE_STEP_MS = 200;

/** Share of the listener's volume that is left at `now`, 1 → 0 over the last minute. */
export function sleepShare(endsAt: number | null, now: number): number {
  if (endsAt === null) return 1;
  const left = Math.min(1, Math.max(0, (endsAt - now) / SLEEP_FADE_MS));
  // Squared: loudness is heard on a curve, an even line would seem to drop only at the very end.
  return left * left;
}

/** Tells the engine how loud to play. The slider keeps the listener's own value. */
export function sendVolume() {
  const share = sleepShare(useSleepTimer.getState().endsAt, Date.now());
  invoke('audio_set_volume', { volume: usePlayerStore.getState().volume * share }).catch(
    console.error,
  );
}

let nextCheck: ReturnType<typeof setTimeout> | undefined;

function checkTimer() {
  clearTimeout(nextCheck);
  const { endsAt, cancel } = useSleepTimer.getState();
  if (endsAt === null) return;
  const left = endsAt - Date.now();
  if (left <= 0) {
    // Paused before the timer goes: the full volume comes back only with the next play.
    usePlayerStore.getState().pause();
    cancel();
    return;
  }
  if (left <= SLEEP_FADE_MS) sendVolume();
  // At most a second ahead: a computer that slept meanwhile is late by no more than that.
  const wait = left <= SLEEP_FADE_MS ? FADE_STEP_MS : Math.min(1000, left - SLEEP_FADE_MS);
  nextCheck = setTimeout(checkTimer, wait);
}

/** Consume this one-shot before changing the player; its subscriptions run synchronously. */
export function pauseAfterTrack(): boolean {
  const { afterTrack, cancel } = useSleepTimer.getState();
  if (!afterTrack) return false;
  cancel();
  usePlayerStore.getState().pause();
  return true;
}

let started = false;

export function initSleepTimer() {
  if (started) return;
  started = true;

  useSleepTimer.subscribe((state, previous) => {
    if (state.endsAt === previous.endsAt) return;
    // Called off, or moved further away, in the middle of the fade.
    if (usePlayerStore.getState().isPlaying) sendVolume();
    checkTimer();
  });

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
