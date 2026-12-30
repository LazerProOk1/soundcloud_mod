import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { LikeStop } from '../lib/like-queue';
import { tauriStorage } from '../lib/tauri-storage';

interface LikeSenderState {
  /** The account that has signed in to soundcloud.com in the window of the app. */
  owner: string | null;
  state: 'rest' | 'signingIn' | 'sending' | 'checking' | LikeStop;
  /** Since the sending began. */
  sent: number;
  left: number;
}

export const useLikeSenderStore = create<LikeSenderState>()(
  persist((): LikeSenderState => ({ owner: null, state: 'rest', sent: 0, left: 0 }), {
    name: 'sc-like-sender',
    storage: createJSONStorage(() => tauriStorage),
    partialize: ({ owner }) => ({ owner }) as LikeSenderState,
  }),
);
