/** A like, or a like taken back, that the server has not confirmed. */
export interface UnsentLike<T = unknown> {
  /** Whose it is; null while the account is not known, and then it is not kept either. */
  owner: string | null;
  track: T;
  liked: boolean;
}

/** The likes as the listener left them: a list from the server does not know of these changes. */
export function withUnsent<T extends { urn: string }>(items: T[], unsent: UnsentLike<T>[]): T[] {
  if (unsent.length === 0) return items;
  const listed = new Set(items.map((item) => item.urn));
  const added = unsent.filter((it) => it.liked && !listed.has(it.track.urn)).reverse();
  const removed = new Set(unsent.filter((it) => !it.liked).map((it) => it.track.urn));
  return [
    ...added.map((it) => it.track),
    ...items.filter((item) => removed.size === 0 || !removed.has(item.urn)),
  ];
}

/**
 * What a failure says about the like: the server will never take it, it stumbled over this one, or
 * nothing gets through now, whatever the song. A like that is not there needs no taking back.
 */
export function answerTo(error: unknown, liked: boolean): 'done' | 'refused' | 'later' | 'stop' {
  const status = (error as { status?: number } | null)?.status;
  if (!status || [401, 408, 429, 503].includes(status)) return 'stop';
  if (status >= 500) return 'later';
  return status === 404 && !liked ? 'done' : 'refused';
}
