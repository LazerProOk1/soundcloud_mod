import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { tauriStorage } from '../lib/tauri-storage';
import type { UnsentLike } from '../lib/unsent-likes';
import { useAuthStore } from './auth';
import type { Track } from './player';

type Unsent = UnsentLike<Track>;

/** Likes that wait here until the server takes them, of every account, the oldest first. */
export const useUnsentLikesStore = create<{ likes: Unsent[] }>()(
  persist((): { likes: Unsent[] } => ({ likes: [] }), {
    name: 'sc-unsent-likes',
    storage: createJSONStorage(() => tauriStorage),
    partialize: ({ likes }) => ({ likes: likes.filter((it) => it.owner) }),
  }),
);

const ofOwner = (likes: Unsent[], owner: string | null) => likes.filter((it) => it.owner === owner);

/** Those of the account in the app. */
export const unsentLikes = () =>
  ofOwner(useUnsentLikesStore.getState().likes, useAuthStore.getState().ownerUrn);

export function useUnsentLikes() {
  const likes = useUnsentLikesStore((s) => s.likes);
  const owner = useAuthStore((s) => s.ownerUrn);
  return useMemo(() => ofOwner(likes, owner), [likes, owner]);
}

/** Only the last wish about a song counts. */
export function keepUnsent(track: Track, liked: boolean): Unsent {
  const like = { owner: useAuthStore.getState().ownerUrn, track, liked };
  useUnsentLikesStore.setState(({ likes }) => ({
    likes: [...likes.filter((it) => it.owner !== like.owner || it.track.urn !== track.urn), like],
  }));
  return like;
}

/** False when the listener has changed their mind meanwhile: a newer wish has taken its place. */
export function dropUnsent(like: Unsent): boolean {
  const { likes } = useUnsentLikesStore.getState();
  if (!likes.includes(like)) return false;
  useUnsentLikesStore.setState({ likes: likes.filter((it) => it !== like) });
  return true;
}
