// The rules and the pauses follow SoundCloud-Core by zxcloli666 (MIT, see NOTICE.md).

/** What the server says of a list next to its page: it answers at once and reads SoundCloud after. */
export interface ListSync {
  status: string;
  conflictCode?: string | null;
  lastCompletedAt?: string | null;
  /** The same for the tracks of a playlist. */
  observedAt?: string | null;
  errorCode?: string | null;
  retryAfterSeconds?: number | null;
  syncedItems?: number | null;
  /** Changes made in the app that SoundCloud has not got yet: its own list is the older one. */
  pendingOperations?: number | null;
}

/** A list that the server has not read to its end yet, and what the listener can do about it. */
export interface Late {
  /** The server was asked in vain so many times that the app has given up. */
  stopped: boolean;
  asking: boolean;
  ask: () => void;
}

const readAt = (sync: ListSync) => sync.lastCompletedAt ?? sync.observedAt ?? null;

const NOT_READ_YET = ['unhydrated', 'legacy_review', 'retry_wait'];

/** A newer list is on its way. */
export function isListComing(sync: ListSync | null | undefined): boolean {
  if (!sync || sync.errorCode) return false;
  if (sync.status === 'conflict') return sync.conflictCode === 'catalog_incomplete';
  return sync.status === 'refreshing' || NOT_READ_YET.includes(sync.status);
}

/** The server has never read the list to its end: what is missing may well be there. */
export function isListPartial(sync: ListSync | null | undefined): boolean {
  return !!sync && isListComing(sync) && !readAt(sync);
}

export function hasListMoved(now: ListSync | null, before: ListSync): boolean {
  return (
    !now ||
    now.status !== before.status ||
    (now.conflictCode ?? null) !== (before.conflictCode ?? null) ||
    readAt(now) !== readAt(before) ||
    (now.errorCode ?? null) !== (before.errorCode ?? null) ||
    (now.syncedItems ?? null) !== (before.syncedItems ?? null)
  );
}

const FIRST_MS = 10_000;
const LONGEST_MS = 60_000;
const RARE_MS = 5 * 60_000;
/** A quarter of an hour of asking, then an hour of asking rarely. */
const OFTEN = 17;
const RARELY = 12;

/** How long to wait before the server is asked again, when it was `asked` times; false to give up. */
export function listPause(asked: number, sync: ListSync | null | undefined): number | false {
  if (asked >= OFTEN + RARELY) return false;
  if (asked >= OFTEN) return RARE_MS;
  const first = Math.max((sync?.retryAfterSeconds ?? 0) * 1000, FIRST_MS);
  return Math.min(first * 1.5 ** asked, LONGEST_MS);
}
