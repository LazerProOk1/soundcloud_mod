import { create } from 'zustand';
import {
  enterMiniPlayer,
  exitMiniPlayer,
  MINI_MODES,
  type MiniMode,
  setMiniMode,
} from '../lib/window';

interface MiniPlayerState {
  isMini: boolean;
  /** The window is changing its size. */
  busy: boolean;
  mode: MiniMode;
  enter: () => Promise<void>;
  exit: () => Promise<void>;
  /** Controls → the sung line → the whole text → controls. */
  nextMode: () => Promise<void>;
  /** The view it opens in; for the settings, where the mini player itself is not on screen. */
  choose: (mode: MiniMode) => void;
}

const MODE_KEY = 'sc-mini-mode';
const savedMode = globalThis.localStorage?.getItem(MODE_KEY) as MiniMode | null | undefined;

export const useMiniPlayerStore = create<MiniPlayerState>()((set, get) => {
  const change = async (work: () => Promise<void>, then: Partial<MiniPlayerState>) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await work();
      set(then);
    } finally {
      set({ busy: false });
    }
  };
  return {
    isMini: false,
    busy: false,
    mode: savedMode && MINI_MODES.includes(savedMode) ? savedMode : 'line',

    enter: async () => {
      if (!get().isMini) await change(() => enterMiniPlayer(get().mode), { isMini: true });
    },
    exit: async () => {
      if (get().isMini) await change(exitMiniPlayer, { isMini: false });
    },
    choose: (mode) => {
      localStorage.setItem(MODE_KEY, mode);
      set({ mode });
    },
    nextMode: async () => {
      const was = get().mode;
      const mode = MINI_MODES[(MINI_MODES.indexOf(was) + 1) % MINI_MODES.length];
      localStorage.setItem(MODE_KEY, mode);
      await change(() => setMiniMode(mode, was), { mode });
    },
  };
});
