import { create } from 'zustand';

const AFTER_LOGIN_MS = 5000;
/** Closed by hand: the rest of the app still works, so do not ask again on every page. */
const AFTER_CLOSING_MS = 10 * 60_000;

interface SessionExpiryState {
  sessionExpired: boolean;
  quietUntil: number;
  setSessionExpired: (v: boolean) => void;
  markReAuthed: () => void;
  /** "Not now". */
  dismiss: () => void;
}

export const useSessionExpiryStore = create<SessionExpiryState>((set, get) => ({
  sessionExpired: false,
  quietUntil: 0,
  setSessionExpired: (sessionExpired) => {
    if (sessionExpired && Date.now() < get().quietUntil) return;
    set({ sessionExpired });
  },
  markReAuthed: () => set({ quietUntil: Date.now() + AFTER_LOGIN_MS }),
  dismiss: () => set({ sessionExpired: false, quietUntil: Date.now() + AFTER_CLOSING_MS }),
}));
