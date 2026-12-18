import { Channel, invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { create } from 'zustand';
import i18n from '../i18n';
import { useAuthStore } from '../stores/auth';
import { usePlayerStore } from '../stores/player';
import { api } from './api';
import {
  appendShortcutTrack,
  normalizeShortcut,
  SHORTCUT_ACTIONS,
  type ShortcutAction,
  ShortcutBindings,
} from './global-playback-shortcuts';
import { invalidateAllLikesCache, type PagedResponse, type Playlist } from './hooks';
import { isUrnLiked, optimisticToggleLike } from './likes';
import { getSessionRevision } from './live-session';
import { queryClient } from './query-client';

type Assignments = Partial<Record<ShortcutAction, string>>;
type Destination = { ownerUrn: string; urn: string; title: string };
const STORAGE_KEY = 'sc-global-playback-shortcuts-v1';
const MAX_PLAYLIST_PAGES = 30;

function readSettings(): { keys: Assignments; destination: Destination | null } {
  const keys: Assignments = {};
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    for (const action of SHORTCUT_ACTIONS) {
      const value = data.keys?.[action];
      if (typeof value !== 'string') continue;
      try {
        const key = normalizeShortcut(value);
        if (key) keys[action] = key;
      } catch {
        // An obsolete or malformed chord is intentionally not registered.
      }
    }
    const p = data.destination;
    if (
      p &&
      typeof p.ownerUrn === 'string' &&
      typeof p.urn === 'string' &&
      typeof p.title === 'string'
    ) {
      return { keys, destination: { ownerUrn: p.ownerUrn, urn: p.urn, title: p.title } };
    }
  } catch {
    // When storage is unavailable or corrupt, default to no OS key grabs.
  }
  return { keys, destination: null };
}

export const useGlobalShortcuts = create<{
  status: 'loading' | 'ready' | 'unavailable';
  keys: Assignments;
  active: Assignments;
  errors: Assignments;
  destination: Destination | null;
}>()(() => ({ status: 'loading', active: {}, errors: {}, ...readSettings() }));

function storageSettings(keys: Assignments, destination: Destination | null) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ keys, destination }));
}

async function apply(action: ShortcutAction, value: string) {
  const previous = useGlobalShortcuts.getState().keys;
  await bindings.replace(action, value);
  const keys = { ...useGlobalShortcuts.getState().keys };
  const key = bindings.active(action);
  if (key) keys[action] = key;
  else delete keys[action];
  try {
    storageSettings(keys, useGlobalShortcuts.getState().destination);
  } catch {
    await bindings.replace(action, previous[action] ?? '').catch(() => undefined);
    useGlobalShortcuts.setState({
      active: Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a, bindings.active(a) ?? undefined])),
    });
    throw new Error('storage');
  }
  useGlobalShortcuts.setState((s) => ({
    keys,
    active: keysForActive(),
    errors: { ...s.errors, [action]: undefined },
  }));
}

function keysForActive() {
  return Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a, bindings.active(a) ?? undefined]));
}

let interactions = Promise.resolve();
export function setGlobalShortcut(action: ShortcutAction, value: string) {
  if (useGlobalShortcuts.getState().status !== 'ready') {
    return Promise.reject(new Error('unavailable'));
  }
  const task = interactions.then(() => apply(action, value));
  interactions = task.catch(() => undefined);
  return task;
}

export function setShortcutDestination(playlist: Playlist | null) {
  const owner = useAuthStore.getState().user?.urn;
  if (playlist && (!owner || playlist.user?.urn !== owner)) throw new Error('playlistMissing');
  const destination =
    playlist && owner ? { ownerUrn: owner, urn: playlist.urn, title: playlist.title } : null;
  try {
    storageSettings(useGlobalShortcuts.getState().keys, destination);
  } catch {
    throw new Error('storage');
  }
  useGlobalShortcuts.setState({ destination });
}

const bindings = new ShortcutBindings(
  {
    register(key, handler) {
      const pressed = new Channel<void>();
      pressed.onmessage = handler;
      return invoke('register_playback_shortcut', { accelerator: key, pressed });
    },
    unregister: (key) => invoke('unregister_playback_shortcut', { accelerator: key }),
  },
  (action) => void perform(action),
);

let started: Promise<void> | undefined;
export function restoreGlobalShortcuts() {
  started ??= (async () => {
    const supported = await invoke<boolean>('begin_playback_shortcuts').catch(() => false);
    if (!supported) {
      useGlobalShortcuts.setState({ status: 'unavailable' });
      return;
    }
    const saved = useGlobalShortcuts.getState().keys;
    const errors: Assignments = {};
    for (const action of SHORTCUT_ACTIONS) {
      if (!saved[action]) continue;
      try {
        await bindings.replace(action, saved[action]);
      } catch {
        errors[action] = 'conflict';
      }
    }
    useGlobalShortcuts.setState({ status: 'ready', active: keysForActive(), errors });
  })();
  return started;
}

const busy = new Set<ShortcutAction>();

async function perform(action: ShortcutAction) {
  // Avoid acting while the user is editing locally. A previously focused input must not
  // block global shortcuts when another app has focus or this window is in the tray.
  if (
    document.hasFocus() &&
    document.activeElement?.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
    )
  )
    return;
  const { currentTrack, togglePlay, next } = usePlayerStore.getState();
  if (!currentTrack) return;
  if (action === 'toggle') return togglePlay();
  if (action === 'next') return next();
  if (busy.has(action)) return;
  const user = useAuthStore.getState().user;
  if (!user || !useAuthStore.getState().sessionId) {
    toast.error(i18n.t('shortcuts.signIn'));
    return;
  }
  const revision = getSessionRevision();
  busy.add(action);
  try {
    if (action === 'like') {
      if (isUrnLiked(currentTrack.urn) || currentTrack.user_favorite) return;
      await api(`/likes/tracks/${encodeURIComponent(currentTrack.urn)}`, {
        method: 'POST',
        silent: true,
      });
      if (getSessionRevision() !== revision) return;
      optimisticToggleLike(queryClient, currentTrack, true);
      invalidateAllLikesCache();
      toast.success(i18n.t('shortcuts.liked'));
    } else {
      const destination = useGlobalShortcuts.getState().destination;
      if (!destination || destination.ownerUrn !== user.urn) {
        toast.error(i18n.t('shortcuts.playlistMissing'));
        return;
      }
      const added = await addToDestination(destination, currentTrack.urn, revision);
      if (getSessionRevision() !== revision) return;
      toast.success(i18n.t(added ? 'shortcuts.added' : 'shortcuts.alreadyAdded'));
    }
  } catch {
    if (getSessionRevision() === revision) toast.error(i18n.t('shortcuts.actionFailed'));
  } finally {
    busy.delete(action);
  }
}

async function addToDestination(destination: Destination, trackUrn: string, revision: number) {
  const path = `/playlists/${encodeURIComponent(destination.urn)}`;
  const playlist = await api<Playlist>(path, { silent: true });
  const expected = playlist.track_count;
  if (
    playlist.urn !== destination.urn ||
    playlist.user?.urn !== destination.ownerUrn ||
    !Number.isInteger(expected) ||
    expected < 0 ||
    expected > MAX_PLAYLIST_PAGES * 200
  ) {
    throw new Error('incomplete');
  }
  const assertCurrent = () => {
    if (
      getSessionRevision() !== revision ||
      useGlobalShortcuts.getState().destination !== destination
    ) {
      throw new Error('stale');
    }
  };
  const trackUrns: string[] = [];
  if (expected > 0) {
    for (let page = 0; ; page++) {
      assertCurrent();
      if (page >= MAX_PLAYLIST_PAGES) throw new Error('incomplete');
      const data = await api<PagedResponse<{ urn: string }>>(
        `${path}/tracks?limit=200&page=${page}`,
        { silent: true },
      );
      if (
        !Array.isArray(data.collection) ||
        typeof data.has_more !== 'boolean' ||
        data.page !== page ||
        data.collection.some((track) => !track || typeof track.urn !== 'string')
      ) {
        throw new Error('incomplete');
      }
      trackUrns.push(...data.collection.map((track) => track.urn));
      if (!data.has_more) break;
      if (data.collection.length === 0 || trackUrns.length > expected)
        throw new Error('incomplete');
    }
  }
  const replacement = appendShortcutTrack(expected, trackUrns, trackUrn);
  assertCurrent();
  if (!replacement) return false;
  // The API replaces the whole list, not just one entry. Abort if another editor changed it
  // while pages were being read. The server does not expose a documented atomic append.
  const latest = await api<Playlist>(path, { silent: true });
  assertCurrent();
  if (
    latest.urn !== destination.urn ||
    latest.user?.urn !== destination.ownerUrn ||
    !playlist.last_modified ||
    latest.last_modified !== playlist.last_modified ||
    latest.track_count !== expected
  ) {
    throw new Error('incomplete');
  }
  await api(path, {
    method: 'PUT',
    body: JSON.stringify({ playlist: { tracks: replacement.map((urn) => ({ urn })) } }),
    silent: true,
  });
  if (getSessionRevision() === revision) {
    void queryClient.invalidateQueries({ queryKey: ['playlist', destination.urn] });
    void queryClient.invalidateQueries({ queryKey: ['me', 'playlists'] });
  }
  return true;
}
