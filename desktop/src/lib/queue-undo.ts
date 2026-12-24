import type { Track } from '../stores/player';

/** The queue as it stood before it was cleared. */
export interface ClearedQueue {
  queue: Track[];
  originalQueue: Track[] | null;
  queueIndex: number;
  currentUrn: string | null;
  /** How many tracks from the top the clearing left in place. */
  kept: number;
}

export interface QueueNow {
  queue: Track[];
  originalQueue: Track[] | null;
  queueIndex: number;
  currentTrack: Track | null;
}

/**
 * Brings a cleared queue back. What was added since stays, at the end; when something else plays by
 * now, only the tracks that were still to come return, after the queue of today.
 */
export function restoreQueue(
  was: ClearedQueue,
  now: QueueNow,
): Pick<QueueNow, 'queue' | 'originalQueue' | 'queueIndex'> {
  if (now.queueIndex === was.kept - 1 && (now.currentTrack?.urn ?? null) === was.currentUrn) {
    const added = now.queue.slice(was.kept);
    return {
      queue: [...was.queue, ...added],
      originalQueue: was.originalQueue && [...was.originalQueue, ...added],
      queueIndex: was.queueIndex,
    };
  }
  const missed = was.queue.slice(was.queueIndex + 1);
  return {
    queue: [...now.queue, ...missed],
    originalQueue: now.originalQueue && [...now.originalQueue, ...missed],
    queueIndex: now.queueIndex,
  };
}
