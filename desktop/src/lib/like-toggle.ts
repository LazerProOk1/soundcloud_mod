import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from 'sonner';
import i18n from '../i18n';
import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import { type Track, usePlayerStore } from '../stores/player';
import { dropUnsent, keepUnsent, unsentLikes, useUnsentLikes } from '../stores/unsent-likes';
import { api } from './api';
import { isUrnDisliked, toggleDislike } from './dislikes';
import { invalidateAllLikesCache } from './hooks';
import { isUrnLiked, optimisticToggleLike, showInLikes } from './likes';
import { answerTo, type UnsentLike } from './unsent-likes';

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
  const like = keepUnsent(track, liked);
  return !(await sendUnsentLikes(qc)).includes(like);
}

let running: Promise<UnsentLike<Track>[]> | null = null;

/** Sends what waits, one by one, so that two wishes about one song never overtake each other. */
export function sendUnsentLikes(qc: QueryClient) {
  if (!running) {
    running = send(qc);
    void running.finally(() => {
      running = null;
    });
  }
  return running;
}

/** Returns what the server has refused. */
async function send(qc: QueryClient) {
  const refused: UnsentLike<Track>[] = [];
  const stumbled = new Set<UnsentLike<Track>>();
  while (!useAppStatusStore.getState().offlineBypass) {
    const like = unsentLikes().find((it) => !stumbled.has(it));
    if (!like) break;
    const { track, liked, owner } = like;
    let answer: ReturnType<typeof answerTo> = 'done';
    let failure: unknown;
    try {
      await api(`/likes/tracks/${encodeURIComponent(track.urn)}`, {
        method: liked ? 'POST' : 'DELETE',
        body: liked ? JSON.stringify(track) : undefined,
        silent: true,
      });
    } catch (error) {
      failure = error;
      // Nobody to keep it for.
      answer = owner ? answerTo(error, liked) : 'refused';
    }
    if (answer === 'stop') break;
    if (answer === 'later') {
      stumbled.add(like);
    } else if (dropUnsent(like)) {
      if (answer === 'done') {
        // The list may have been read anew while the like was on its way.
        showInLikes(qc, track, liked);
        void qc.invalidateQueries({ queryKey: ['track', track.urn, 'favoriters'] });
      } else {
        refused.push(like);
        optimisticToggleLike(qc, track, !liked);
        const { status } = failure as { status?: number };
        if (status) toast.error(i18n.t('errors.request', { status }));
      }
    }
  }
  return refused;
}

/** Keeps trying while the app is open and something waits. */
export function useUnsentLikeSender() {
  const qc = useQueryClient();
  const waiting = useUnsentLikes().length > 0;
  const online = useAppStatusStore((s) => s.navigatorOnline && !s.offlineBypass);
  const signedIn = useAuthStore((s) => !!s.sessionId);
  const ready = waiting && online && signedIn;
  useEffect(() => {
    if (!ready) return;
    void sendUnsentLikes(qc);
    const timer = setInterval(() => void sendUnsentLikes(qc), TRY_AGAIN_MS);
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
