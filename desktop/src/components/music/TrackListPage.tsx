import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../library-workspace.css';
import { durLong } from '../../lib/formatters';
import { Clock, Loader2, Search, Shuffle, X } from '../../lib/icons';
import { type Track, usePlayerStore } from '../../stores/player';
import { PlayFab } from '../ui/PlayFab';
import { VirtualList } from '../ui/VirtualList';
import { OfflineDownloadButton } from './OfflineDownloadButton';
import { TRACK_GRID, TRACK_GRID_NO_ALBUM, TrackTableRow, trackAlbum } from './TrackTableRow';

/** A shared collection view; artwork identifies the list and the track table stays in reach. */
export const TrackListPage = React.memo(function TrackListPage({
  kind,
  title,
  tile,
  tracks,
  totalCount,
  isLoading,
  onRetry,
  footer,
  downloadable,
  subtitle,
  description,
  actions,
  banner,
  renderRows,
  rowsWhenEmpty,
  emptyMessage,
  navigation,
}: {
  kind?: string;
  title: string;
  /** Square artwork / gradient tile shown in the header. */
  tile: React.ReactNode;
  tracks: Track[];
  totalCount?: number;
  isLoading?: boolean;
  /** Set when loading failed: the empty state then offers a retry instead of "nothing here". */
  onRetry?: () => void;
  /** e.g. an infinite-scroll sentinel */
  footer?: React.ReactNode;
  /** Shows a "save for offline" button for these tracks (kept in the protected likes folder). */
  downloadable?: boolean;
  /** Line under the title (e.g. the owner). */
  subtitle?: React.ReactNode;
  description?: string;
  /** Extra buttons in the action row (like, pin, copy link...). */
  actions?: React.ReactNode;
  /** Panel between the action row and the table (e.g. listening totals on the history page). */
  banner?: React.ReactNode;
  /** Custom row rendering (e.g. drag-and-drop for own playlists). */
  renderRows?: (shown: Track[], showAlbum: boolean) => React.ReactNode;
  /** renderRows also draws rows that are not tracks yet (an import still searching). */
  rowsWhenEmpty?: boolean;
  emptyMessage?: string;
  navigation?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (tr) => tr.title.toLowerCase().includes(q) || tr.user?.username?.toLowerCase().includes(q),
    );
  }, [tracks, query]);
  const totalMs = useMemo(() => tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0), [tracks]);
  // Reserve the legacy full-width layout for import rows, which can still be unresolved.
  // Other lists don't spend title width on an almost empty album column.
  const showAlbum = useMemo(
    () =>
      !!rowsWhenEmpty ||
      (tracks.length > 0 && tracks.filter((tr) => trackAlbum(tr)).length >= tracks.length * 0.25),
    [tracks, rowsWhenEmpty],
  );

  const shuffle = usePlayerStore((s) => s.shuffle);
  const currentUrn = usePlayerStore((s) => s.currentTrack?.urn);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  // The big button follows playback when the current track comes from this list.
  // O(1) per track change instead of a linear scan of the whole list.
  const trackUrns = useMemo(() => new Set(tracks.map((tr) => tr.urn)), [tracks]);
  const listActive = !!currentUrn && trackUrns.has(currentUrn);
  const showPause = listActive && isPlaying;
  const play = () => {
    if (listActive) {
      usePlayerStore.getState().togglePlay();
      return;
    }
    if (!shown.length) return;
    const first = shuffle ? shown[Math.floor(Math.random() * shown.length)] : shown[0];
    usePlayerStore.getState().play(first, shown);
  };

  return (
    <div className="workspace-page workspace-tracks min-h-full">
      <div className="workspace-inner">
        {navigation && <div className="mb-3">{navigation}</div>}
        <header className="workspace-track-hero">
          <div className="workspace-cover">{tile}</div>
          <div className="min-w-0">
            {kind && <p className="workspace-caption">{kind}</p>}
            <h1 className="workspace-title">{title}</h1>
            {subtitle && <div className="mt-2 text-sm">{subtitle}</div>}
            <p className="workspace-caption pt-1">
              {totalCount !== undefined && totalCount !== tracks.length
                ? t('trackList.loadedCount', { count: tracks.length, total: totalCount })
                : t('trackList.meta', { count: tracks.length, duration: durLong(totalMs) })}
            </p>
            {description && (
              <details className="workspace-summary">
                <summary>{t('trackList.description')}</summary>
                <p className="mt-2 whitespace-pre-wrap">{description}</p>
              </details>
            )}
          </div>
        </header>

        <div className="workspace-track-toolbar workspace-toolrow">
          <PlayFab playing={showPause} disabled={!shown.length} onClick={play} />
          <button
            type="button"
            onClick={() => usePlayerStore.getState().toggleShuffle()}
            aria-label={t('trackList.shuffle')}
            aria-pressed={shuffle}
            className="workspace-action"
          >
            <Shuffle size={18} />
          </button>
          {actions}
          {downloadable && <OfflineDownloadButton tracks={tracks} />}
          <div className="workspace-search">
            <Search
              aria-hidden="true"
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/55"
            />
            <input
              type="search"
              aria-label={t('trackList.searchHere')}
              aria-keyshortcuts="Escape"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder={t('trackList.searchHere')}
              className="workspace-input ps-9 pe-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('common.clear')}
                className="workspace-action absolute end-0 top-0"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {banner && <div className="mb-5">{banner}</div>}

        <div className="workspace-track-table">
          <div
            className={`workspace-track-head grid ${showAlbum ? TRACK_GRID : TRACK_GRID_NO_ALBUM} items-center gap-4 px-4 h-9 mb-2 border-b`}
          >
            <span className="text-center">#</span>
            <span>{t('trackList.title', 'Title')}</span>
            {showAlbum && <span>{t('trackList.album', 'Album')}</span>}
            <span />
            <span className="flex justify-end" aria-label={t('trackList.duration')}>
              <Clock size={15} aria-hidden="true" />
            </span>
          </div>

          {isLoading && tracks.length === 0 ? (
            <div className="workspace-state" role="status" aria-label={t('common.loading')}>
              <Loader2 size={28} className="animate-spin" />
            </div>
          ) : shown.length === 0 && !(rowsWhenEmpty && renderRows && !query) ? (
            onRetry && !query ? (
              <div className="workspace-state">
                <p role="status">{t('trackList.loadFailed')}</p>
                <button type="button" onClick={onRetry} className="workspace-action">
                  {t('common.retry')}
                </button>
              </div>
            ) : (
              <p className="workspace-state" role="status">
                {query ? t('library.noMatches') : (emptyMessage ?? t('trackList.empty'))}
              </p>
            )
          ) : renderRows ? (
            renderRows(shown, showAlbum)
          ) : (
            <VirtualList
              items={shown}
              rowHeight={56}
              getItemKey={(track) => track.urn}
              renderItem={(track, index) => (
                <TrackTableRow track={track} index={index} queue={shown} noAlbum={!showAlbum} />
              )}
            />
          )}
          {!query && footer}
        </div>
      </div>
    </div>
  );
});
