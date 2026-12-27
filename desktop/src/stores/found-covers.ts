import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { tauriStorage } from '../lib/tauri-storage';

/** Covers of tracks that were uploaded without one. */
interface FoundCoversState {
  /** By the urn of the track; null when the catalogue has none. */
  covers: Record<string, string | null>;
  keep: (urn: string, cover: string | null) => void;
}

const MOST = 1500;

export const useFoundCoversStore = create<FoundCoversState>()(
  persist(
    (set) => ({
      covers: {},
      keep: (urn, cover) => set((s) => ({ covers: { ...s.covers, [urn]: cover } })),
    }),
    {
      name: 'sc-found-covers',
      storage: createJSONStorage(() => tauriStorage),
      partialize: (s) => ({ covers: Object.fromEntries(Object.entries(s.covers).slice(-MOST)) }),
    },
  ),
);
