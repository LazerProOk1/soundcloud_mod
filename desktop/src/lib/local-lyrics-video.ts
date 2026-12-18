/** App-origin-only media. No source paths, provider URLs, or portable backups. */
export type LyricsVideoTiming = 'clip' | 'loop';
export type LyricsVideoFailure = 'format' | 'size' | 'quota' | 'storage' | 'decode';
export type LyricsVideo = { media: Blob; timing: LyricsVideoTiming };

const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 96 * 1024 * 1024;
const MAX_FILES = 24;
const DB_NAME = 'sc-local-lyrics-video-v1';
const CLIPS = 'clips';
const SIZES = 'sizes';

export class LyricsVideoError extends Error {
  constructor(public readonly reason: LyricsVideoFailure) {
    super(reason);
  }
}

export function clipKey(profile: string, urn: string): string {
  return JSON.stringify([profile, urn]);
}

async function normalize(file: File): Promise<Blob> {
  if (file.size > MAX_FILE_BYTES) throw new LyricsVideoError('size');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const mp4 = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  const webm = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  const type = mp4 ? 'video/mp4' : webm ? 'video/webm' : null;
  if (!type || file.name.toLowerCase().split('.').pop() !== type.slice(6)) {
    throw new LyricsVideoError('format');
  }
  // Slicing gives just a Blob, not the original File or its name.
  return file.slice(0, file.size, type);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(CLIPS);
      req.result.createObjectStore(SIZES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new LyricsVideoError('storage'));
  });
}

async function transact<T>(
  mode: IDBTransactionMode,
  signal: AbortSignal,
  effect: (
    clips: IDBObjectStore,
    sizes: IDBObjectStore,
    report: (value: T) => void,
    quota: () => void,
  ) => void,
): Promise<T> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const db = await openDb();
  try {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CLIPS, SIZES], mode);
      let result: T;
      let overBudget = false;
      const abort = () => tx.abort();
      signal.addEventListener('abort', abort, { once: true });
      tx.oncomplete = () => {
        signal.removeEventListener('abort', abort);
        resolve(result);
      };
      tx.onabort = () => {
        signal.removeEventListener('abort', abort);
        if (signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
        else
          reject(
            new LyricsVideoError(
              overBudget || tx.error?.name === 'QuotaExceededError' ? 'quota' : 'storage',
            ),
          );
      };
      try {
        effect(
          tx.objectStore(CLIPS),
          tx.objectStore(SIZES),
          (value) => {
            result = value;
          },
          () => {
            overBudget = true;
            tx.abort();
          },
        );
      } catch {
        tx.abort();
      }
    });
  } finally {
    db.close();
  }
}

export function readLyricsVideo(key: string, signal: AbortSignal): Promise<LyricsVideo | null> {
  return transact('readonly', signal, (clips, _sizes, done) => {
    const req = clips.get(key);
    req.onsuccess = () => done(req.result ?? null);
  });
}

export async function attachLyricsVideo(
  key: string,
  file: File,
  timing: LyricsVideoTiming,
  signal: AbortSignal,
): Promise<LyricsVideo> {
  const media = await normalize(file);
  const clip = { media, timing };
  return transact('readwrite', signal, (clips, sizes, done, quota) => {
    let count = 0;
    let bytes = media.size;
    const cursor = sizes.openCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (row) {
        if (row.key !== key) {
          count++;
          bytes += row.value as number;
        }
        row.continue();
      } else if (count >= MAX_FILES || bytes > MAX_TOTAL_BYTES) quota();
      else {
        clips.put(clip, key);
        sizes.put(media.size, key);
        done(clip);
      }
    };
  });
}

export function changeLyricsVideoTiming(
  key: string,
  timing: LyricsVideoTiming,
  signal: AbortSignal,
): Promise<LyricsVideo | null> {
  return transact('readwrite', signal, (clips, _sizes, done) => {
    const req = clips.get(key);
    req.onsuccess = () => {
      const current = req.result as LyricsVideo | undefined;
      const next = current ? { ...current, timing } : null;
      if (next) clips.put(next, key);
      done(next);
    };
  });
}

export function detachLyricsVideo(key: string, signal: AbortSignal): Promise<null> {
  return transact('readwrite', signal, (clips, sizes, done) => {
    clips.delete(key);
    sizes.delete(key);
    done(null);
  });
}

type Prefs = { enabled: boolean; darkness: number };
export const DEFAULT_VIDEO_PREFS: Prefs = { enabled: false, darkness: 72 };
export const MIN_VIDEO_DARKNESS = 64;
export const MAX_VIDEO_DARKNESS = 92;

function prefsKey(profile: string) {
  return `sc-video-background:${profile}`;
}

export function readVideoPrefs(profile: string): Prefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(prefsKey(profile)) ?? 'null');
    const darkness = parsed?.darkness;
    return {
      enabled: parsed?.enabled === true,
      darkness:
        typeof darkness === 'number' && Number.isFinite(darkness)
          ? Math.max(MIN_VIDEO_DARKNESS, Math.min(MAX_VIDEO_DARKNESS, darkness))
          : DEFAULT_VIDEO_PREFS.darkness,
    };
  } catch {
    return DEFAULT_VIDEO_PREFS;
  }
}

export function persistVideoPrefs(profile: string, prefs: Prefs) {
  localStorage.setItem(prefsKey(profile), JSON.stringify(prefs));
}
