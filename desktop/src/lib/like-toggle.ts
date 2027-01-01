import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import { type Track, usePlayerStore } from '../stores/player';
import { unsentMarks, unsentSongs } from '../stores/unsent-likes';
import { api } from './api';
import { isUrnDisliked, toggleDislike } from './dislikes';
import { invalidateAllLikesCache } from './hooks';
import { isUrnLiked, optimisticToggleLike, showInLikes } from './likes';
import { sendUnsentMarks } from './marks';
import { senderOf } from './unsent-sender';

const TRY_AGAIN_MS = 60_000;

/**
 * (Un)likes a track. The heart changes at once and stays so: without an answer from the server the
 * change waits on this device. False only when the server will not have it, and it is undone.
 * A like takes the dislike back.
 */
export async function setTrackLiked(
  qc: QueryClient,
  track: Track,
  liked: boolean,
): Promise<boolean> {
  if (liked && isUrnDisliked(track.urn)) void toggleDislike(qc, track, false);
  optimisticToggleLike(qc, track, liked);
  invalidateAllLikesCache();
  const like = unsentSongs.keep(track, liked);
  return !(await sendUnsentLikes(qc)).includes(like);
}

export const sendUnsentLikes = senderOf(unsentSongs, {
  ask: ({ track, liked }) =>
    api(`/likes/tracks/${encodeURIComponent(track.urn)}`, {
      method: liked ? 'POST' : 'DELETE',
      body: liked ? JSON.stringify(track) : undefined,
      silent: true,
    }),
  done: (qc, { track, liked }) => {
    // The list may have been read anew while the like was on its way.
    showInLikes(qc, track, liked);
    void qc.invalidateQueries({ queryKey: ['track', track.urn, 'favoriters'] });
  },
  undo: (qc, { track, liked }) => optimisticToggleLike(qc, track, !liked),
});

/** Keeps trying while the app is open and something waits. */
export function useUnsentLikeSender() {
  const qc = useQueryClient();
  const songs = unsentSongs.useAll().length;
  const marks = unsentMarks.useAll().length;
  const online = useAppStatusStore((s) => s.navigatorOnline && !s.offlineBypass);
  const signedIn = useAuthStore((s) => !!s.sessionId);
  const ready = songs + marks > 0 && online && signedIn;
  useEffect(() => {
    if (!ready) return;
    const send = () => {
      void sendUnsentLikes(qc);
      void sendUnsentMarks(qc);
    };
    send();
    const timer = setInterval(send, TRY_AGAIN_MS);
    return () => clearInterval(timer);
  }, [qc, ready]);
}

/** Dislikes or un-dislikes a track. Disliking also unlikes it and skips it if it is playing. */
export async function setTrackDisliked(qc: QueryClient, track: Track, disliked: boolean) {
  // A track read before it was liked does not know of the like.
  if (disliked && (track.user_favorite || isUrnLiked(track.urn))) {
    void setTrackLiked(qc, track, false);
  }
  if (disliked) {
    const { currentTrack, next } = usePlayerStore.getState();
    if (currentTrack?.urn === track.urn) next();
  }
  await toggleDislike(qc, track, disliked);
}
