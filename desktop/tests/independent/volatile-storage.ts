import { createJSONStorage } from 'zustand/middleware';

// Memory only. Returning null on first read mirrors a fresh install.
const values = new Map<string, string>();
export const tauriStorage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value);
  },
  removeItem: (key: string) => {
    values.delete(key);
  },
};
export const quietStorage = () => createJSONStorage(() => tauriStorage);
