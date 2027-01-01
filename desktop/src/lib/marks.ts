import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../stores/auth';
import { unsentMarks } from '../stores/unsent-likes';
import { api } from './api';
import { noteTakenBack } from './site-lists';
import { senderOf } from './unsent-sender';

/** The server hears of a change late: lists read at once would come without it. */
const LISTS_ANEW_MS = 3000;

/** The two marks that are not for a song: following a person and liking a playlist. */
const KINDS = {
  users: {
    list: 'followings',
    path: (urn: string) => `/me/followings/${encodeURIComponent(urn)}`,
    method: 'PUT',
    isOn: (urn: string, me: string) =>
      api<boolean>(`/users/${encodeURIComponent(me)}/followings/${encodeURIComponent(urn)}`),
    changes: (urn: string) => [
      ['me', 'followings'],
      ['user', urn],
    ],
  },
  playlists: {
    list: 'liked-playlists',
    path: (urn: string) => `/likes/playlists/${encodeURIComponent(urn)}`,
    method: 'POST',
    isOn: async (urn: string) =>
      (await api<{ liked: boolean }>(`/likes/playlists/${encodeURIComponent(urn)}`)).liked,
    changes: () => [['me', 'likes', 'playlists']],
  },
} as const;
const kindOf = (urn: string) =>
  urn.startsWith('soundcloud:users:') ? KINDS.users : KINDS.playlists;

const markKey = (urn: string, me: string | null) => ['mark', me, urn];

/** Whether a person is followed or a playlist is liked: as it was left here, or as the server says. */
export function useMark(urn: string) {
  const me = useAuthStore((s) => s.ownerUrn);
  const unsent = unsentMarks.useAll().find((it) => it.track.urn === urn);
  const { data = false, isLoading } = useQuery({
    queryKey: markKey(urn, me),
    queryFn: () => kindOf(urn).isOn(urn, me!),
    enabled: !!me,
  });
  return { on: unsent ? unsent.liked : data, isLoading: isLoading && !unsent };
}

/**
 * Follows a person or likes a playlist, or takes that back. Without an answer from the server the
 * change waits on this device, like that of a song. False only when the server will not have it.
 */
export async function setMark(qc: QueryClient, urn: string, on: boolean): Promise<boolean> {
  noteTakenBack(kindOf(urn).list, urn, !on);
  const mark = unsentMarks.keep({ urn }, on);
  return !(await sendUnsentMarks(qc)).includes(mark);
}

export const sendUnsentMarks = senderOf(unsentMarks, {
  ask: ({ track: { urn }, liked }) => {
    const { path, method } = kindOf(urn);
    return api(path(urn), { method: liked ? method : 'DELETE', silent: true });
  },
  done: (qc, { owner, track: { urn }, liked }) => {
    // An answer that is on its way may be older than the change.
    void qc.cancelQueries({ queryKey: markKey(urn, owner) });
    qc.setQueryData(markKey(urn, owner), liked);
    setTimeout(() => {
      for (const queryKey of kindOf(urn).changes(urn)) void qc.invalidateQueries({ queryKey });
    }, LISTS_ANEW_MS);
  },
  undo: (_qc, { track: { urn }, liked }) => noteTakenBack(kindOf(urn).list, urn, liked),
});
