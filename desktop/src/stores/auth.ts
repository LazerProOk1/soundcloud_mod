import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { fetchWithAuthFallback, setSessionId } from '../lib/api';
import { getSessionRevision } from '../lib/live-session';
import { tauriStorage } from '../lib/tauri-storage';
import { useAppStatusStore } from './app-status';

interface User {
  id: number;
  urn: string;
  username: string;
  avatar_url: string;
  permalink_url: string;
  followers_count: number;
  followings_count: number;
  track_count: number;
  playlist_count: number;
  public_favorites_count: number;
}

interface AuthState {
  sessionId: string | null;
  user: User | null;
  /** Public identifier verified by /me, for the offline likes snapshot. */
  ownerUrn: string | null;
  isAuthenticated: boolean;
  setSession: (sessionId: string) => void;
  fetchUser: () => Promise<void>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      sessionId: null,
      user: null,
      ownerUrn: null,
      isAuthenticated: false,

      setSession: (sessionId: string) => {
        setSessionId(sessionId);
        set(
          get().sessionId === sessionId
            ? { sessionId, isAuthenticated: true }
            : { sessionId, user: null, ownerUrn: null, isAuthenticated: true },
        );
      },

      fetchUser: async () => {
        const { sessionId } = get();
        if (!sessionId) return;
        setSessionId(sessionId);
        const revision = getSessionRevision();
        const user = await fetchWithAuthFallback<User>('/me');
        if (getSessionRevision() !== revision) return;
        set({ user, ownerUrn: user.urn, isAuthenticated: true });
      },

      logout: () => {
        setSessionId(null);
        // Also leave the offline bypass, otherwise the offline-only shell keeps hiding Login.
        useAppStatusStore.getState().setOfflineBypass(false);
        set({ sessionId: null, user: null, ownerUrn: null, isAuthenticated: false });
      },
    }),
    {
      name: 'sc-auth',
      storage: createJSONStorage(() => tauriStorage),
      partialize: (state) => ({ sessionId: state.sessionId, ownerUrn: state.ownerUrn }),
      onRehydrateStorage: () => (state) => {
        if (state?.sessionId) {
          setSessionId(state.sessionId);
        }
      },
    },
  ),
);
