import { createJSONStorage, type PersistStorage, type StateStorage } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';

/* ── Storage for Zustand persist ────────────────────────────────
 *
 * Primary: localStorage — synchronous, always reliable in WebView2.
 * Tauri's WebView2 persists localStorage in
 *   %LOCALAPPDATA%\com.lazerprook1.soundcloudmod\EBWebView\...
 * so data survives between app launches automatically.
 *
 * Non-auth stores also get a best-effort JSON backup in
 *   %APPDATA%\com.lazerprook1.soundcloudmod\<name>.json
 * for human-readable backup / cross-profile portability.        */

const LS_PREFIX = '__sc_store_';

/** Write a backup copy to %APPDATA%\com.lazerprook1.soundcloudmod\ (best-effort). */
async function writeFileBackup(name: string, value: string): Promise<void> {
  try {
    const { writeTextFile, mkdir, BaseDirectory } = await import('@tauri-apps/plugin-fs');
    const base = BaseDirectory.AppData;
    // Ensure directory exists first
    await mkdir('.', { baseDir: base, recursive: true }).catch(() => {});
    await writeTextFile(`${name}.json`, value, { baseDir: base });
  } catch {
    // Best-effort only — localStorage already has the data
  }
}

/** Try to read from the file backup (returns null on any failure). */
async function readFileBackup(name: string): Promise<string | null> {
  try {
    const { readTextFile, exists, BaseDirectory } = await import('@tauri-apps/plugin-fs');
    const base = BaseDirectory.AppData;
    if (await exists(`${name}.json`, { baseDir: base })) {
      return await readTextFile(`${name}.json`, { baseDir: base });
    }
  } catch {
    // ignore
  }
  return null;
}

async function removeFileBackup(name: string): Promise<void> {
  try {
    const { remove, BaseDirectory } = await import('@tauri-apps/plugin-fs');
    await remove(`${name}.json`, { baseDir: BaseDirectory.AppData });
  } catch {
    // Older installs might not have a backup at all.
  }
}

export const tauriStorage: StateStorage = {
  /** Read: localStorage first (fast), fall back to file backup. */
  getItem: async (name: string): Promise<string | null> => {
    // Fast path: localStorage
    const lsValue = localStorage.getItem(LS_PREFIX + name);
    if (lsValue !== null) {
      // Only a legacy build wrote this extra plaintext credential file.
      if (name === 'sc-auth') await removeFileBackup(name);
      return lsValue;
    }

    // Slow path: maybe stored in file from an older version
    const fileValue = await readFileBackup(name);
    if (fileValue !== null) {
      // Migrate to localStorage for next time
      try {
        localStorage.setItem(LS_PREFIX + name, fileValue);
        if (name === 'sc-auth') await removeFileBackup(name);
      } catch {
        /* ok */
      }
    }
    return fileValue;
  },

  /** Preferences can be backed up; credentials stay in WebView storage. */
  setItem: (name: string, value: string): void | Promise<void> => {
    try {
      localStorage.setItem(LS_PREFIX + name, value);
    } catch {
      // No room (a long queue): the old value must not hide the newer one in the file.
      if (name !== 'sc-auth') localStorage.removeItem(LS_PREFIX + name);
      // Never create a credential file if the WebView store is unavailable.
      if (name === 'sc-auth') return;
    }
    if (name === 'sc-auth') return removeFileBackup(name);
    return writeFileBackup(name, value);
  },

  /** Remove from both locations. */
  removeItem: async (name: string): Promise<void> => {
    try {
      localStorage.removeItem(LS_PREFIX + name);
    } catch {
      /* ok */
    }
    await removeFileBackup(name);
  },
};

const QUIET_MS = 500;

/**
 * For a large store that changes in bursts (the queue): changes in a row are written once, and a
 * change of something that is not saved is not written at all. One step of the volume used to write
 * the whole queue, a megabyte, twice.
 */
export function quietStorage<S extends object>(): PersistStorage<S> | undefined {
  const whole = createJSONStorage<S>(() => tauriStorage);
  if (!whole) return whole;
  let saved: S | null = null;
  let waiting: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    waiting?.();
    waiting = null;
  };
  globalThis.addEventListener?.('pagehide', flush);
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  return {
    getItem: whole.getItem,
    setItem: (name, value) => {
      if (saved && shallow(saved, value.state)) return;
      saved = value.state;
      waiting = () => void whole.setItem(name, value);
      clearTimeout(timer);
      timer = setTimeout(flush, QUIET_MS);
    },
    removeItem: (name) => {
      clearTimeout(timer);
      waiting = null;
      saved = null;
      return whole.removeItem(name);
    },
  };
}
