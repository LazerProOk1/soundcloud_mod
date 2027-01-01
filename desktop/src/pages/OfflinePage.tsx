import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TrackListPage } from '../components/music/TrackListPage';
import { Segmented } from '../components/ui/Segmented';
import { SendAgainButton } from '../components/ui/SendAgainButton';
import { listCachedUrns } from '../lib/cache';
import { fetchAllLikedTracks } from '../lib/hooks';
import { RotateCcw } from '../lib/icons';
import { getOfflineLikedTracks, getOfflineTracksByUrns } from '../lib/offline-index';
import { useSyncQueue } from '../lib/sync-queue';
import { syncState } from '../lib/sync-state';
import { withUnsent } from '../lib/unsent-likes';
import { useAppStatusStore } from '../stores/app-status';
import type { Track } from '../stores/player';
import { unsentLikes } from '../stores/unsent-likes';

interface OfflineLibraryState {
  cachedTracks: Track[];
  likedTracks: Track[];
  cachedUrns: Set<string>;
}

type OfflineSectionKey = 'likes' | 'cached';

const EMPTY_STATE: OfflineLibraryState = {
  cachedTracks: [],
  likedTracks: [],
  cachedUrns: new Set(),
};

function buildPlayableQueue(tracks: Track[], cachedUrns: Set<string>) {
  return tracks.filter((track) => cachedUrns.has(track.urn));
}

const StatusBadge = React.memo(function StatusBadge() {
  const { t } = useTranslation();
  const mode = useAppStatusStore((s) =>
    s.offlineBypass || !s.navigatorOnline || !s.backendReachable ? 'offline' : 'online',
  );

  const isOffline = mode === 'offline';

  return (
    <span className="inline-flex h-7 items-center gap-2 rounded-[10px] bar-control px-3 text-[12px] font-medium text-white/80">
      <span
        className={`h-1.5 w-1.5 rounded-full ${isOffline ? 'bg-white/40' : 'bg-emerald-400'}`}
      />
      {isOffline ? t('offline.offlineBadge') : t('offline.readyBadge')}
    </span>
  );
});

/** What was changed in the app and has not reached SoundCloud yet; nothing once all of it has. */
function NotSent() {
  const { t } = useTranslation();
  const queue = useSyncQueue();
  const state = queue && syncState(queue);
  if (!state || state.kind === 'done') return null;
  return (
    <div className="flex basis-full flex-wrap items-center gap-3 text-[13px] text-white/70">
      <span>{t(`settings.syncState.${state.kind}`, { ...state })}</span>
      {state.kind === 'refused' && <SendAgainButton />}
    </div>
  );
}

export const OfflinePage = React.memo(() => {
  const { t } = useTranslation();
  const appMode = useAppStatusStore((s) =>
    s.offlineBypass || !s.navigatorOnline || !s.backendReachable ? 'offline' : 'online',
  );
  const [state, setState] = useState<OfflineLibraryState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<OfflineSectionKey>('likes');
  const bgFetchDone = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const loadOffline = async () => {
      try {
        const [likedTracks, cachedUrns] = await Promise.all([
          getOfflineLikedTracks(),
          listCachedUrns(),
        ]);
        const cachedSet = new Set(cachedUrns);
        const cachedTracks = await getOfflineTracksByUrns(cachedUrns);
        if (cancelled) return;

        setState({
          likedTracks: withUnsent(likedTracks, unsentLikes()),
          cachedTracks,
          cachedUrns: cachedSet,
        });
      } catch (error) {
        console.warn('[Offline] Failed to load local cache:', error);
        if (cancelled) return;
        setState(EMPTY_STATE);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadOffline();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (appMode !== 'online' || bgFetchDone.current) {
      return;
    }

    let cancelled = false;

    const syncAllLikes = async () => {
      try {
        const allLikes = await fetchAllLikedTracks();
        bgFetchDone.current = true;
        if (cancelled) return;

        const cachedUrns = await listCachedUrns();
        const cachedSet = new Set(cachedUrns);
        const cachedTracks = await getOfflineTracksByUrns(cachedUrns);
        if (cancelled) return;

        setState({ likedTracks: allLikes, cachedTracks, cachedUrns: cachedSet });
      } catch {
        // Offline mode can continue from local index only.
      }
    };

    void syncAllLikes();

    return () => {
      cancelled = true;
    };
  }, [appMode]);

  useEffect(() => {
    if (
      activeSection === 'likes' &&
      state.likedTracks.length === 0 &&
      state.cachedTracks.length > 0
    ) {
      setActiveSection('cached');
    }

    if (
      activeSection === 'cached' &&
      state.cachedTracks.length === 0 &&
      state.likedTracks.length > 0
    ) {
      setActiveSection('likes');
    }
  }, [activeSection, state.cachedTracks.length, state.likedTracks.length]);

  const likedPlayable = useMemo(
    () => buildPlayableQueue(state.likedTracks, state.cachedUrns),
    [state.likedTracks, state.cachedUrns],
  );
  const tracks = activeSection === 'likes' ? likedPlayable : state.cachedTracks;

  return (
    <TrackListPage
      title={t('nav.offline')}
      subtitle={
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge />
          {appMode === 'offline' && (
            <button
              type="button"
              // Back online in place: the page switches to its online view, no jump to Home.
              onClick={() => useAppStatusStore.getState().resetConnectivity()}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white hover:underline cursor-pointer"
            >
              <RotateCcw size={13} />
              {t('offline.tryOnline')}
            </button>
          )}
          {appMode === 'online' && (
            <button
              type="button"
              onClick={() => useAppStatusStore.getState().setOfflineBypass(true)}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/70 hover:text-white hover:underline cursor-pointer"
            >
              {t('offline.goOffline')}
            </button>
          )}
          {appMode === 'online' && <NotSent />}
        </div>
      }
      tracks={tracks}
      isLoading={loading}
      actions={
        <span className="ml-2">
          <Segmented
            value={activeSection}
            onChange={setActiveSection}
            options={[
              { id: 'likes', label: `${t('offline.likesTitle')} ${likedPlayable.length}` },
              { id: 'cached', label: `${t('offline.cachedTitle')} ${state.cachedTracks.length}` },
            ]}
          />
        </span>
      }
    />
  );
});
