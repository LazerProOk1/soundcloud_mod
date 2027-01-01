import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { tauriStorage } from '../lib/tauri-storage';
import type { UnsentLike } from '../lib/unsent-likes';
import { useAuthStore } from './auth';
import type { Track } from './player';

export type WaitingLikes<T extends { urn: string }> = ReturnType<typeof waitingLikes<T>>;

/** Likes that wait on this device until the server takes them, of every account, oldest first. */
function waitingLikes<T extends { urn: string }>(name: string) {
  type Unsent = UnsentLike<T>;
  const useStore = create<{ likes: Unsent[] }>()(
    persist((): { likes: Unsent[] } => ({ likes: [] }), {
      name,
      storage: createJSONStorage(() => tauriStorage),
      partialize: ({ likes }) => ({ likes: likes.filter((it) => it.owner) }),
    }),
  );
  const ofOwner = (likes: Unsent[], owner: string | null) =>
    likes.filter((it) => it.owner === owner);

  return {
    useStore,

    /** Those of the account in the app. */
    all: () => ofOwner(useStore.getState().likes, useAuthStore.getState().ownerUrn),

    useAll() {
      const likes = useStore((s) => s.likes);
      const owner = useAuthStore((s) => s.ownerUrn);
      return useMemo(() => ofOwner(likes, owner), [likes, owner]);
    },

    /** Only the last wish about a thing counts. */
    keep(track: T, liked: boolean): Unsent {
      const like = { owner: useAuthStore.getState().ownerUrn, track, liked };
      useStore.setState(({ likes }) => ({
        likes: [
          ...likes.filter((it) => it.owner !== like.owner || it.track.urn !== track.urn),
          like,
        ],
      }));
      return like;
    },

    /** False when the listener has changed their mind meanwhile: a newer wish is in its place. */
    drop(like: Unsent): boolean {
      const { likes } = useStore.getState();
      if (!likes.includes(like)) return false;
      useStore.setState({ likes: likes.filter((it) => it !== like) });
      return true;
    },
  };
}

export const unsentSongs = waitingLikes<Track>('sc-unsent-likes');
export const { all: unsentLikes, useAll: useUnsentLikes } = unsentSongs;

/** Follows and the likes of playlists. */
export const unsentMarks = waitingLikes<{ urn: string }>('sc-unsent-marks');
