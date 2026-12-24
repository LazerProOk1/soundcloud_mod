/**
 * A server that refuses the session: ask for the profile once more, quietly. If that is refused too,
 * the login has really run out, and the window asks to sign in again.
 */

import { useAuthStore } from '../stores/auth';
import { useSessionExpiryStore } from '../stores/session-expiry';
import { ApiError } from './api-client';
import { queryClient } from './query-client';

const RL_WINDOW_MS = 15_000;
const RL_THRESHOLD = 3;
/** Requests that were already on their way come back refused as well: they are the same news. */
const QUIET_MS = 5_000;

let rlHits: number[] = [];
let renewing = false;
let quietUntil = 0;

async function renew() {
  if (renewing || Date.now() < quietUntil) return;
  renewing = true;
  try {
    await useAuthStore.getState().fetchUser();
    queryClient.invalidateQueries();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      useSessionExpiryStore.getState().setSessionExpired(true);
    }
  } finally {
    renewing = false;
    quietUntil = Date.now() + QUIET_MS;
  }
}

/** Every 429. */
export function noteRateLimit(): void {
  const now = Date.now();
  rlHits = [...rlHits, now].filter((t) => now - t < RL_WINDOW_MS);
  if (rlHits.length >= RL_THRESHOLD) {
    rlHits = [];
    void renew();
  }
}

/** Every 401. */
export function noteAuthGap(): void {
  void renew();
}

export function noteSuccess(): void {
  rlHits = [];
}
