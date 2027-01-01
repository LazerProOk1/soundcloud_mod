import React, { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { art, durLong } from '../../lib/formatters';
import { Clock, Music, Search, Shuffle, WifiOff } from '../../lib/icons';
import { listSearch } from '../../lib/list-search';
import type { Late } from '../../lib/list-sync';
import { numbered } from '../../lib/playlist-list';
import { getArtistDisplay } from '../../lib/track-display';
import { type Track, usePlayerStore } from '../../stores/player';
import { Button } from '../ui/Button';
import { PILL_BTN } from '../ui/buttonClass';
import { PageLight } from '../ui/PageLight';
import { PageTitle } from '../ui/PageTitle';
import { PlayFab } from '../ui/PlayFab';
import { SearchField } from '../ui/SearchField';
import { VirtualList } from '../ui/VirtualList';
import { BusyNote, LateList, Nothing, RowsWait } from '../ui/Waiting';
import { type ListRest, OfflineDownloadButton } from './OfflineDownloadButton';
import { TRACK_GRID, TRACK_GRID_NO_ALBUM, TrackTableRow, trackAlbum } from './TrackTableRow';

/**
 * A list of tracks under a big title. A playlist or an album comes with its cover (`tile`); the lists
 * the app keeps itself (likes, history, offline) have none and start with the title alone.
 */
export const TrackListPage = React.memo(function TrackListPage({
  kind,
  title,
  tile,
  header,
  colorFrom,
  tracks,
  totalCount,
  isLoading,
  busy,
  late,
  onRetry,
  onRetryMore,
  footer,
  downloadable,
  rest,
  subtitle,
  description,
  actions,
  banner,
  renderRows,
  rowsWhenEmpty,
}: {
  /** What it is, over the title of a page with a cover. */
  kind?: string;
  title: string;
  /** The cover in the header. */
  tile?: React.ReactNode;
  /** Stands instead of the title and the cover; gets the line with the count and the length. */
  header?: (meta: string) => React.ReactNode;
  /** Artwork whose light falls on the header; the first cover of the list otherwise. */
  colorFrom?: string | null;
  tracks: Track[];
  totalCount?: number;
  isLoading?: boolean;
  /** The server is too busy to give the list and is being asked again. */
  busy?: boolean;
  /** The server has not read the whole list from SoundCloud yet. */
  late?: Late | null;
  /** Set when loading failed: the empty state then offers a retry instead of "nothing here". */
  onRetry?: () => void;
  /** Keep the existing rows visible when a later page failed. */
  onRetryMore?: () => void;
  /** e.g. an infinite-scroll sentinel */
  footer?: React.ReactNode;
  /**
   * Shows a "save for offline" button for these tracks (kept in the protected likes folder). Names
   * the list: a page that goes over to another one must not save it for a click on the first.
   */
  downloadable?: string;
  /** What of the list is still to come, for the button above. */
  rest?: ListRest;
  /** Line under the title (e.g. the owner). */
  subtitle?: React.ReactNode;
  description?: string;
  /** Extra buttons in the action row (like, pin, copy link...). */
  actions?: React.ReactNode;
  /** Panel between the action row and the table (e.g. listening totals on the history page). */
  banner?: React.ReactNode;
  /** Custom row rendering (e.g. drag-and-drop for own playlists). */
  renderRows?: (shown: Track[]) => React.ReactNode;
  /** renderRows also draws rows that are not tracks yet (an import still searching). */
  rowsWhenEmpty?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  // A list of thousands takes longer to search than a letter to type.
  const wanted = useDeferredValue(query);
  const shown = useMemo(() => {
    if (!wanted.trim()) return tracks;
    const found = listSearch(wanted);
    return tracks.filter((tr) => found(tr.title, getArtistDisplay(tr).primary, tr.user?.username));
  }, [tracks, wanted]);
  // A song may stand in a list twice. With one key for both a row that is gone would stay there.
  const keys = useMemo(() => numbered(shown.map((tr) => tr.urn)), [shown]);
  const totalMs = useMemo(() => tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0), [tracks]);
  const waiting = !!isLoading && tracks.length === 0;
  const onlyLate = !!late && !busy && !waiting && tracks.length === 0;
  // "0 tracks" would be a lie before the list is here; the blank keeps the line's place.
  const meta = waiting
    ? '\u00a0'
    : t('trackList.meta', { count: totalCount ?? tracks.length, duration: durLong(totalMs) });
  // Most uploads have no album: an almost empty column only wastes width. Lists that draw their
  // own rows (renderRows) keep the full layout.
  const showAlbum = useMemo(
    () => !!renderRows || tracks.filter((tr) => trackAlbum(tr)).length >= tracks.length * 0.25,
    [tracks, renderRows],
  );

  // Nothing to play, shuffle or search in: only the words, and the buttons the page adds itself.
  const bare = !isLoading && tracks.length === 0 && !rowsWhenEmpty;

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
    <div className="min-h-full">
      {header ? (
        header(meta)
      ) : (
        <header
          className={`@container relative flex items-end gap-8 px-8 ${tile ? 'min-h-[300px] pt-14 pb-8' : 'pt-12 pb-7'}`}
        >
          <PageLight cover={colorFrom ?? art(tracks[0]?.artwork_url, 't300x300')} />
          {tile && (
            <div
              data-cover-target
              className="relative size-[clamp(148px,27cqw,228px)] shrink-0 rounded-[12px] overflow-hidden cover-shadow np-cover-img"
            >
              {tile}
            </div>
          )}
          <div className="relative min-w-0 pb-1">
            {tile ? (
              <>
                {kind && <p className="text-[13px] font-medium text-white/55">{kind}</p>}
                <h1
                  title={title}
                  className="mt-2 text-[clamp(30px,7.6cqw,76px)] font-bold tracking-[-0.045em] leading-[1.04] text-balance text-white line-clamp-2 pb-[0.08em]"
                >
                  {title}
                </h1>
              </>
            ) : (
              <PageTitle>{title}</PageTitle>
            )}
            {subtitle && <div className="mt-3 text-[14px] text-white">{subtitle}</div>}
            {!bare && <p className="mt-3 text-[14px] text-white/62">{meta}</p>}
          </div>
        </header>
      )}

      {(!bare || actions) && (
        <div className="relative px-8 pb-6 flex items-center gap-3">
          {!bare && (
            <>
              <PlayFab playing={showPause} disabled={!shown.length} onClick={play} />
              {/* Shuffle is a toggle (dot = on), like Spotify/Justify. */}
              <button
                type="button"
                onClick={() => usePlayerStore.getState().toggleShuffle()}
                title={t('trackList.shuffle', 'Shuffle')}
                aria-pressed={shuffle}
                className={`relative w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                  shuffle ? 'text-accent' : 'text-white/60 hover:text-white'
                } ml-2 ui-icon`}
              >
                <Shuffle size={20} />
                {shuffle && <span className="absolute bottom-0 w-1 h-1 rounded-full bg-accent" />}
              </button>
            </>
          )}
          {actions}
          {downloadable && !bare && (
            <OfflineDownloadButton key={downloadable} tracks={tracks} rest={rest} />
          )}
          <div className="flex-1" />
          {bare ? null : searchOpen || !tile ? (
            <SearchField
              autoFocus={searchOpen}
              value={query}
              onChange={setQuery}
              onBlur={() => !query && setSearchOpen(false)}
              placeholder={t('trackList.searchHere', 'Search in this list')}
            />
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title={t('trackList.searchHere', 'Search in this list')}
              className="w-10 h-10 rounded-full flex items-center justify-center text-white/60 hover:text-white ui-icon cursor-pointer"
            >
              <Search size={20} />
            </button>
          )}
        </div>
      )}

      {description && (
        <p className="px-8 -mt-1 mb-4 max-w-3xl text-[13px] leading-relaxed text-white/55 whitespace-pre-wrap break-words line-clamp-3 hover:line-clamp-none">
          {description}
        </p>
      )}

      {(busy || late) && !onlyLate && (
        <div className="px-8 pb-4">
          <BusyNote late={busy ? null : late} />
        </div>
      )}
      {banner && <div className="px-8 pb-4">{banner}</div>}
      {onRetryMore && (
        <div className="mx-8 mb-4 flex flex-wrap items-center gap-3">
          <p role="status" className="text-[13px] text-white/65">
            {t('trackList.loadMoreFailed')}
          </p>
          <button type="button" className={PILL_BTN} onClick={onRetryMore}>
            {t('trackList.retryMore')}
          </button>
        </div>
      )}

      <div className="px-4 pb-8">
        {tile && !bare && (
          <div
            className={`grid ${showAlbum ? TRACK_GRID : TRACK_GRID_NO_ALBUM} items-center gap-4 px-4 h-9 mb-2 border-b border-white/[0.06] text-[12px] text-white/55`}
          >
            <span className="text-center">#</span>
            <span>{t('trackList.title', 'Title')}</span>
            {showAlbum && <span>{t('trackList.album', 'Album')}</span>}
            <span />
            <span className="flex justify-end">
              <Clock size={15} />
            </span>
          </div>
        )}

        {waiting ? (
          <RowsWait count={10} />
        ) : onlyLate ? (
          <LateList icon={<Music size={40} />} late={late} />
        ) : shown.length === 0 && !(rowsWhenEmpty && renderRows && !query) ? (
          onRetry && !query ? (
            <Nothing
              icon={<WifiOff size={40} />}
              title={t('trackList.loadFailed')}
              desc={t('common.errorDesc')}
            >
              <Button kind="main" className="px-5" onClick={onRetry}>
                {t('common.retry')}
              </Button>
            </Nothing>
          ) : (
            <Nothing
              icon={query ? <Search size={40} /> : <Music size={40} />}
              title={t(query ? 'library.noMatches' : 'trackList.empty')}
              desc={query ? undefined : t('trackList.emptyDesc')}
            />
          )
        ) : renderRows ? (
          renderRows(shown)
        ) : (
          <VirtualList
            items={shown}
            rowHeight={56}
            getItemKey={(_, index) => keys[index]}
            renderItem={(track, index) => (
              <TrackTableRow track={track} index={index} queue={shown} noAlbum={!showAlbum} />
            )}
          />
        )}
        {!query && footer}
      </div>
    </div>
  );
});
