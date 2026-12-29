interface Counts {
  /** Not sent yet, the delayed ones among them. */
  pendingCount: number;
  /** SoundCloud has put them off until `retryInSec` passes. */
  delayedCount: number;
  /** Did not go through; the refused ones among them. */
  failedCount: number;
  /** Refused for good: they go again only when asked to. */
  deadCount: number;
  retryInSec?: number | null;
}

export interface SyncQueue extends Counts {
  needsRelogin: boolean;
  actions?: (Counts & { kind: string })[];
}

export type SyncState =
  | { kind: 'done' | 'relogin' }
  | { kind: 'refused' | 'retrying' | 'waiting'; count: number }
  | { kind: 'delayed'; count: number; minutes: number };

/** The one thing to tell about the queue: first what needs the listener, then what passes by itself. */
export function syncState(queue: SyncQueue): SyncState {
  if (queue.needsRelogin) return { kind: 'relogin' };
  if (queue.deadCount > 0) return { kind: 'refused', count: queue.deadCount };
  if (queue.delayedCount > 0) {
    const minutes = Math.max(1, Math.ceil((queue.retryInSec ?? 0) / 60));
    return { kind: 'delayed', count: queue.delayedCount, minutes };
  }
  if (queue.failedCount > 0) return { kind: 'retrying', count: queue.failedCount };
  if (queue.pendingCount > 0) return { kind: 'waiting', count: queue.pendingCount };
  return { kind: 'done' };
}

/** Likes and unlikes that SoundCloud does not know of. */
export function likesOnTheWay(queue: SyncQueue | undefined): number {
  const likes = queue?.actions?.find((it) => it.kind === 'likes');
  return likes ? likes.pendingCount + likes.failedCount : 0;
}
