import { useQueryClient } from '@tanstack/react-query';
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../library-workspace.css';
import { Link, useSearchParams } from 'react-router-dom';
import { PlaylistTile } from '../components/layout/Sidebar';
import { TrackTableRow } from '../components/music/TrackTableRow';
import { LetterAvatar } from '../components/ui/LetterAvatar';
import { isUrnDisliked, toggleDislike, useDislikedCount, useDislikedTracks } from '../lib/dislikes';
import { art } from '../lib/formatters';
import {
  type Playlist,
  type SCUser,
  useMyFollowings,
  useMyLikedPlaylists,
  useMyPlaylists,
} from '../lib/hooks';
import {
  ArrowLeft,
  Clock,
  Download,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  Search as SearchIcon,
  ThumbsDown,
  X,
} from '../lib/icons';
import { useAuthStore } from '../stores/auth';
import { importCounts, useImportsStore } from '../stores/imports';
import { useLibraryLocalStore } from '../stores/library-local';
import type { Track } from '../stores/player';

type Kind = 'playlist' | 'artist' | 'album' | 'import';
type Filter = 'all' | Kind;
type Sort = 'recent' | 'az';
type View = 'grid' | 'list';

interface Item {
  key: string;
  kind: Kind;
  title: string;
  subtitle: string;
  to: string;
  playlist?: Playlist;
  user?: SCUser;
}

const ALBUM_TYPES = /album|^ep$|single|compilation/i;

/** Remembered per device: how the library is shown. */
const VIEW_KEY = 'sc-library-view';

/** Loads every page of an infinite list (collections are small). */
function useAllPages(q: {
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  isFetchNextPageError?: boolean;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => unknown;
}) {
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError)
      void fetchNextPage({ cancelRefetch: false });
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
}

/* ── Page ─────────────────────────────────────────────────── */

export const Library = React.memo(() => {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const [params] = useSearchParams();
  if (!user)
    return (
      <div className="workspace-page">
        <p className="workspace-inner workspace-caption" role="status">
          {t('library.accountRequired')}
        </p>
      </div>
    );
  return params.get('show') === 'dislikes' ? <DislikesView /> : <Collection />;
});

/** Everything you keep, except single tracks (those live in Liked tracks and History). */
function Collection() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query).trim().toLowerCase();

  const own = useMyPlaylists(50);
  const liked = useMyLikedPlaylists(50);
  const follows = useMyFollowings(50);
  useAllPages(own);
  useAllPages(liked);
  useAllPages(follows);
  const imports = useImportsStore((s) => s.jobs);
  const loading = own.isLoading || liked.isLoading || follows.isLoading;
  const failed = [own, liked, follows].filter((source) => source.isError);
  const retry = () => {
    for (const source of failed) {
      if (source.isFetchNextPageError) void source.fetchNextPage({ cancelRefetch: false });
      else void source.refetch();
    }
  };

  const items = useMemo(() => {
    const out: Item[] = [];
    for (const job of imports) {
      const c = importCounts(job);
      out.push({
        key: job.id,
        kind: 'import',
        title: job.title,
        subtitle:
          job.status === 'done'
            ? t('import.sidebarDone', { found: c.found, total: c.total })
            : t('import.sidebarProgress', { done: c.done, total: c.total }),
        to: `/import/${job.id}`,
      });
    }
    const ownUrns = new Set(own.playlists.map((p) => p.urn));
    const ownSorted = [...own.playlists].sort(
      (a, b) =>
        Date.parse(b.last_modified || b.created_at) - Date.parse(a.last_modified || a.created_at),
    );
    for (const p of ownSorted) {
      out.push({
        key: p.urn,
        kind: 'playlist',
        title: p.title,
        subtitle: t('library.byYou'),
        to: `/playlist/${encodeURIComponent(p.urn)}`,
        playlist: p,
      });
    }
    for (const p of liked.playlists) {
      if (ownUrns.has(p.urn)) continue;
      const album = ALBUM_TYPES.test(p.playlist_type ?? '');
      out.push({
        key: p.urn,
        kind: album ? 'album' : 'playlist',
        title: p.title,
        subtitle: t(album ? 'library.albumBy' : 'library.playlistBy', {
          name: p.user?.username ?? '',
        }),
        to: `/playlist/${encodeURIComponent(p.urn)}`,
        playlist: p,
      });
    }
    for (const u of follows.users) {
      out.push({
        key: u.urn,
        kind: 'artist',
        title: u.username,
        subtitle: t('library.artist'),
        to: `/user/${encodeURIComponent(u.urn)}`,
        user: u,
      });
    }
    return out;
  }, [imports, own.playlists, liked.playlists, follows.users, t]);

  const shown = useMemo(() => {
    let list = filter === 'all' ? items : items.filter((i) => i.kind === filter);
    if (q) {
      list = list.filter(
        (i) => i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q),
      );
    }
    if (sort === 'az') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [items, filter, q, sort]);

  const counts = useMemo(() => {
    const c: Record<Kind, number> = { playlist: 0, artist: 0, album: 0, import: 0 };
    for (const i of items) c[i.kind]++;
    return c;
  }, [items]);

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: t('library.all') },
    { id: 'playlist', label: t('library.playlists') },
    { id: 'artist', label: t('library.artists') },
    { id: 'album', label: t('library.albums') },
    { id: 'import', label: t('library.imports') },
  ];

  const setViewSaved = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* per-device convenience only */
    }
  };

  return (
    <div className="workspace-page">
      <div className="workspace-inner">
        <header className="workspace-library-header">
          <h1 className="workspace-title">{t('sidebar.myLibrary')}</h1>
          {items.length > 0 && (
            <p className="workspace-caption">
              {t('library.collectionCount', { count: items.length })}
            </p>
          )}
        </header>

        <MoreLinks />
        <div className="workspace-toolrow">
          <div className="workspace-filters">
            {chips.map((chip) =>
              chip.id === 'all' || counts[chip.id] > 0 ? (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={filter === chip.id}
                  onClick={() => setFilter(chip.id)}
                  className="workspace-filter"
                >
                  {chip.label}
                </button>
              ) : null,
            )}
          </div>
          <div className="workspace-search">
            <SearchIcon
              aria-hidden="true"
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/55"
            />
            <input
              type="search"
              aria-label={t('library.searchHere')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder={t('library.searchHere')}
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
          <button
            type="button"
            aria-label={t('library.sortLabel')}
            onClick={() => setSort(sort === 'recent' ? 'az' : 'recent')}
            className="workspace-action"
          >
            {sort === 'recent' ? t('library.sortRecent') : t('library.sortAz')}
          </button>
          <div className="flex items-center gap-1">
            {(['grid', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewSaved(v)}
                aria-pressed={view === v}
                aria-label={t(v === 'grid' ? 'library.viewGrid' : 'library.viewList')}
                className="workspace-action"
              >
                {v === 'grid' ? <LayoutGrid size={15} /> : <List size={15} />}
              </button>
            ))}
          </div>
        </div>

        {failed.length > 0 && (
          <div className="workspace-error">
            <p role="status">{t(items.length ? 'library.partialLoad' : 'library.loadFailed')}</p>
            <button type="button" className="workspace-action" onClick={retry}>
              {t('common.retry')}
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="workspace-state" role="status" aria-label={t('common.loading')}>
            <Loader2 size={28} className="animate-spin" />
          </div>
        ) : shown.length === 0 ? (
          failed.length ? null : (
            <p className="workspace-state" role="status">
              {q ? t('library.noMatches') : t('library.empty')}
            </p>
          )
        ) : view === 'grid' ? (
          <div className="workspace-cover-grid">
            {shown.map((item) => (
              <GridCard key={item.key} item={item} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col">
            {shown.map((item) => (
              <ListRow key={item.key} item={item} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Items ────────────────────────────────────────────────── */

function Cover({ item, className }: { item: Item; className: string }) {
  if (item.kind === 'import') {
    return (
      <div
        className={`${className} flex items-center justify-center bg-[var(--work-panel)] text-[var(--work-key)]`}
      >
        <Download size={28} />
      </div>
    );
  }
  if (item.user)
    return (
      <LetterAvatar
        name={item.user.username}
        src={art(item.user.avatar_url, 't300x300')}
        className={className}
      />
    );
  const p = item.playlist;
  return (
    <div className={`${className} overflow-hidden bg-white/[0.06]`}>
      {p && <PlaylistTile urn={p.urn} artwork={p.artwork_url ?? p.tracks?.[0]?.artwork_url} />}
    </div>
  );
}

function GridCard({ item }: { item: Item }) {
  return (
    <Link to={item.to} className="workspace-record">
      <Cover
        item={item}
        className={`aspect-square w-full border border-[var(--work-line)] ${
          item.kind === 'artist' ? 'rounded-full' : 'rounded-lg'
        }`}
      />
      <p className="workspace-record-title mt-3">{item.title}</p>
      <p className="workspace-caption mt-0.5 truncate">{item.subtitle}</p>
    </Link>
  );
}

function ListRow({ item }: { item: Item }) {
  return (
    <Link to={item.to} className="workspace-record-detail">
      <Cover
        item={item}
        className={`w-11 h-11 shrink-0 ${item.kind === 'artist' ? 'rounded-full' : 'rounded-md'}`}
      />
      <span className="min-w-0">
        <span className="workspace-record-title">{item.title}</span>
        <span className="workspace-caption block truncate">{item.subtitle}</span>
      </span>
    </Link>
  );
}

/** Single tracks have their own pages; dislikes live only here. */
function MoreLinks() {
  const { t } = useTranslation();
  // The server's count once its ids are in; the device's own list until then (or offline).
  const local = useLibraryLocalStore((s) => s.disliked.length);
  const dislikes = Math.max(useDislikedCount(), local);
  const links = [
    {
      to: '/liked',
      icon: <Heart size={16} fill="currentColor" />,
      label: t('library.likedTracks'),
    },
    { to: '/history', icon: <Clock size={16} />, label: t('library.history') },
    {
      to: '/library?show=dislikes',
      icon: <ThumbsDown size={16} />,
      label: t('library.dislikes'),
      count: dislikes,
    },
    { to: '/offline', icon: <Download size={16} />, label: t('nav.offline') },
  ];
  return (
    <nav aria-label={t('sidebar.myLibrary')} className="workspace-destinations">
      {links.map((l) => (
        <Link key={l.to} to={l.to} className="workspace-destination">
          <span className="text-white/70">{l.icon}</span>
          {l.label}
          {l.count ? <span className="text-white/45 tabular-nums">{l.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/* ── Dislikes ─────────────────────────────────────────────── */

/** A dislikes row plays the picked track on its own. */
const DislikeRow = React.memo(function DislikeRow({
  track,
  index,
}: {
  track: Track;
  index: number;
}) {
  const queue = useMemo(() => [track], [track]);
  return <TrackTableRow track={track} index={index} queue={queue} />;
});

function DislikesView() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // The server keeps every dislike (from any client on this account); this device's own list
  // fills in while it loads or without a connection. Removed ones drop out of both.
  const local = useLibraryLocalStore((s) => s.disliked);
  const server = useDislikedTracks();
  const tracks = useMemo(() => {
    const seen = new Set<string>();
    // Server rows can be a moment stale after an undo: drop the ones no longer disliked.
    const fromServer = server.tracks.filter((tr) => isUrnDisliked(tr.urn));
    return [...fromServer, ...local].filter((tr) => {
      if (seen.has(tr.urn)) return false;
      seen.add(tr.urn);
      return true;
    });
  }, [server.tracks, local]);
  useDislikedCount(); // re-render when a dislike is removed
  return (
    <div className="workspace-page">
      <div className="workspace-inner">
        <Link to="/library" className="workspace-destination mb-3">
          <ArrowLeft size={15} />
          {t('sidebar.myLibrary')}
        </Link>
        <h1 className="workspace-title mb-5">{t('library.dislikes')}</h1>
        {tracks.length === 0 ? (
          <p className="workspace-state">{t('library.noDislikes')}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {tracks.map((track, i) => (
              <div key={track.urn} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <DislikeRow track={track} index={i} />
                </div>
                <button
                  type="button"
                  title={t('library.undislike')}
                  onClick={() => void toggleDislike(qc, track, false)}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-white/40 hover:text-white ui-icon cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
