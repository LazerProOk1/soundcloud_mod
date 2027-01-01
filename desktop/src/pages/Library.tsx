import { useQueryClient } from '@tanstack/react-query';
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { PlaylistTile } from '../components/layout/Sidebar';
import { TrackTableRow } from '../components/music/TrackTableRow';
import { NewPlaylist } from '../components/playlist/NewPlaylist';
import { Button } from '../components/ui/Button';
import { CoverArt } from '../components/ui/CoverArt';
import { HorizontalScroll } from '../components/ui/HorizontalScroll';
import { LetterAvatar } from '../components/ui/LetterAvatar';
import { PageTitle } from '../components/ui/PageTitle';
import { SearchField } from '../components/ui/SearchField';
import { Segmented } from '../components/ui/Segmented';
import { Sleeve } from '../components/ui/Sleeve';
import { BusyNote, CardsWait, Nothing, PageFailed } from '../components/ui/Waiting';
import {
  isUrnDisliked,
  toggleDislike,
  useDislikedCount,
  useDislikedTracks,
  useDislikesKnown,
  useKeptDislikes,
} from '../lib/dislikes';
import { art } from '../lib/formatters';
import {
  type Playlist,
  type SCUser,
  useHistory,
  useLikedTracks,
  useMyFollowings,
  useMyLikedPlaylists,
  useMyPlaylists,
  usePlaylistCover,
} from '../lib/hooks';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  Heart,
  LayoutGrid,
  List,
  ListMusic,
  Plus,
  ThumbsDown,
  X,
} from '../lib/icons';
import { listSearch } from '../lib/list-search';
import { useAuthStore } from '../stores/auth';
import { useCachedUrnsStore } from '../stores/cached-urns';
import { importCounts, useImportsStore } from '../stores/imports';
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
  fetchNextPage: () => unknown;
}) {
  useEffect(() => {
    if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
  }, [q.hasNextPage, q.isFetchingNextPage, q.fetchNextPage]);
}

/* ── Page ─────────────────────────────────────────────────── */

export const Library = React.memo(() => {
  const [params] = useSearchParams();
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
  const q = useDeferredValue(query).trim();

  const own = useMyPlaylists();
  const liked = useMyLikedPlaylists();
  const follows = useMyFollowings();
  useAllPages(own);
  useAllPages(liked);
  useAllPages(follows);
  const imports = useImportsStore((s) => s.jobs);
  const lists = [own, liked, follows];
  const loading = lists.some((list) => list.isLoading);
  const failed = lists.filter((list) => list.isError);
  const busy = lists.some((list) => list.busy);
  const late = lists.flatMap((list) => list.late ?? []);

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
      const found = listSearch(q);
      list = list.filter((i) => found(i.title, i.subtitle));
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

  // The start page shows every kind in its own section; a filter or a search gives one flat list.
  const sections = filter === 'all' && !q;

  return (
    <div className="px-8 pt-12 pb-10">
      <header className="relative mb-7">
        <PageTitle>{t('sidebar.myLibrary')}</PageTitle>
        <div className="absolute right-0 bottom-0">
          <NewPlaylist>
            <Button className="px-4" icon={<Plus size={17} />}>
              {t('playlist.newPlaylist')}
            </Button>
          </NewPlaylist>
        </div>
        <p className="mt-3 text-[14px] text-white/62">
          {(['playlist', 'artist', 'album'] as const)
            .filter((k) => counts[k] > 0)
            .map((k) => t(`library.count.${k}`, { count: counts[k] }))
            .join(', ')}
        </p>
      </header>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Segmented
          value={filter}
          options={chips.filter((c) => c.id === 'all' || counts[c.id] > 0)}
          onChange={setFilter}
        />
        <div className="flex-1" />
        {!sections && (
          <>
            <Segmented
              value={sort}
              options={[
                { id: 'recent', label: t('library.sortRecent') },
                { id: 'az', label: t('library.sortAz') },
              ]}
              onChange={setSort}
            />
            <Segmented
              value={view}
              options={[
                {
                  id: 'grid',
                  label: '',
                  title: t('library.viewGrid'),
                  icon: <LayoutGrid size={15} />,
                },
                { id: 'list', label: '', title: t('library.viewList'), icon: <List size={15} /> },
              ]}
              onChange={setViewSaved}
            />
          </>
        )}
        <SearchField value={query} onChange={setQuery} placeholder={t('library.searchHere')} />
      </div>

      {sections && <Shortcuts />}

      {(busy || late.length > 0) && (
        <div className="mt-8 mb-6">
          <BusyNote
            late={
              busy
                ? null
                : {
                    stopped: late.every((it) => it.stopped),
                    asking: late.some((it) => it.asking),
                    ask: () => {
                      for (const it of late) it.ask();
                    },
                  }
            }
          />
        </div>
      )}

      {loading && items.length === 0 ? (
        <CardsWait count={12} />
      ) : items.length === 0 && failed.length > 0 ? (
        <PageFailed
          onRetry={() => {
            for (const list of failed) void list.refetch();
          }}
        />
      ) : shown.length === 0 ? (
        <Nothing
          icon={<ListMusic size={40} />}
          title={t(q ? 'library.noMatches' : 'library.empty')}
          desc={q ? undefined : t('trackList.emptyDesc')}
        />
      ) : sections ? (
        <>
          <Shelf
            title={t('library.playlists')}
            items={items.filter((i) => i.kind === 'playlist')}
            onAll={() => setFilter('playlist')}
          />
          <Shelf
            title={t('library.albums')}
            items={items.filter((i) => i.kind === 'album')}
            onAll={() => setFilter('album')}
          />
          {counts.artist > 0 && (
            <section className="mt-12">
              <ShelfTitle
                title={t('library.artists')}
                count={counts.artist}
                onAll={() => setFilter('artist')}
              />
              <HorizontalScroll className="!gap-5">
                {items
                  .filter((i) => i.kind === 'artist')
                  .slice(0, 24)
                  .map((item) => (
                    <div key={item.key} className="w-[132px] shrink-0">
                      <GridCard item={item} />
                    </div>
                  ))}
              </HorizontalScroll>
            </section>
          )}
          <Shelf
            title={t('library.imports')}
            items={items.filter((i) => i.kind === 'import')}
            onAll={() => setFilter('import')}
          />
        </>
      ) : view === 'grid' ? (
        <div className={GRID}>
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
  );
}

/* ── Start page ───────────────────────────────────────────── */

const GRID = 'grid gap-x-5 gap-y-7 grid-cols-[repeat(auto-fill,minmax(168px,1fr))]';
/** More than this and the shelf ends with a link to all of them. */
const SHELF_MAX = 13;

function ShelfTitle({ title, count, onAll }: { title: string; count: number; onAll: () => void }) {
  return (
    <h2 className="mb-4 flex">
      <button
        type="button"
        onClick={onAll}
        className="group/title flex cursor-pointer items-center gap-2 text-[24px] font-bold tracking-[-0.035em] text-white"
      >
        {title}
        <span className="font-medium text-white/55 tabular-nums">{count}</span>
        <ChevronRight
          size={20}
          className="text-white/55 transition-transform group-hover/title:translate-x-1 group-hover/title:text-white"
        />
      </button>
    </h2>
  );
}

/** One kind of the collection, led by its latest item at double size. */
function Shelf({ title, items, onAll }: { title: string; items: Item[]; onAll: () => void }) {
  if (items.length === 0) return null;
  const lead = items.length > 5;
  return (
    <section className="mt-12">
      <ShelfTitle title={title} count={items.length} onAll={onAll} />
      <div className={GRID}>
        {items.slice(0, SHELF_MAX).map((item, i) => (
          <div key={item.key} className={lead && i === 0 ? 'col-span-2 row-span-2' : undefined}>
            <GridCard item={item} large={lead && i === 0} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** The lists the app keeps itself. Three covers from inside spread out like cards in a hand. */
function Shortcut({
  to,
  icon,
  title,
  count,
  covers,
}: {
  to: string;
  icon: React.ReactNode;
  title: string;
  count: string;
  covers: (string | null | undefined)[];
}) {
  const fan = [...new Set(covers.map((c) => art(c, 't200x200')).filter(Boolean))].slice(0, 3);
  return (
    <Link to={to} className="shortcut ui-card">
      <span className="text-white/80">{icon}</span>
      <span className="mt-auto min-w-0">
        <span className="block truncate text-[17px] font-semibold tracking-[-0.02em] text-white">
          {title}
        </span>
        <span className="mt-0.5 block text-[13px] text-white/62 tabular-nums">{count}</span>
      </span>
      <span className="shortcut-fan" aria-hidden="true">
        {fan.map((cover) => (
          <img key={cover} src={cover ?? ''} alt="" />
        ))}
      </span>
    </Link>
  );
}

/** Keeps the line's place until the number is here: a zero would be a lie. */
const UNKNOWN = '\u00a0';

function Shortcuts() {
  const { t } = useTranslation();
  const total = useAuthStore((s) => s.user?.public_favorites_count);
  // The same query as the sidebar's: nothing more is asked of the server.
  const likes = useLikedTracks();
  const history = useHistory();
  const saved = useCachedUrnsStore((s) => s.urns);
  const savedCovers = useMemo(
    () => likes.tracks.filter((tr) => saved.has(tr.urn)).slice(0, 8),
    [likes.tracks, saved],
  );
  // The server's count once its ids are in; the device's own list until then (or offline).
  const local = useKeptDislikes();
  const dislikes = Math.max(useDislikedCount(), local.length);
  const dislikesKnown = useDislikesKnown() || dislikes > 0;
  const covers = (tracks: { artwork_url: string | null }[]) =>
    tracks.slice(0, 8).map((tr) => tr.artwork_url);
  const tracksCount = (count: number) =>
    t('library.tracksCount', { count, value: count.toLocaleString() });
  return (
    <div className="@container">
      <div className="shortcuts">
        <Shortcut
          to="/liked"
          icon={<Heart size={22} />}
          title={t('library.likedTracks')}
          count={
            likes.isLoading && !total
              ? UNKNOWN
              : tracksCount(
                  likes.hasNextPage || likes.isLoading
                    ? Math.max(total ?? 0, likes.tracks.length)
                    : likes.tracks.length,
                )
          }
          covers={covers(likes.tracks)}
        />
        <Shortcut
          to="/history"
          icon={<Clock size={22} />}
          title={t('library.history')}
          count={
            history.data
              ? t('stats.playsCount', { count: history.data.pages[0]?.total ?? 0 })
              : UNKNOWN
          }
          covers={history.entries.slice(0, 8).map((entry) => entry.artworkUrl)}
        />
        <Shortcut
          to="/offline"
          icon={<Download size={22} />}
          title={t('nav.offline')}
          count={tracksCount(saved.size)}
          covers={covers(savedCovers)}
        />
        <Shortcut
          to="/library?show=dislikes"
          icon={<ThumbsDown size={22} />}
          title={t('library.dislikes')}
          count={dislikesKnown ? tracksCount(dislikes) : UNKNOWN}
          covers={covers(local)}
        />
      </div>
    </div>
  );
}

/* ── Items ────────────────────────────────────────────────── */

function Cover({ item, className }: { item: Item; className: string }) {
  if (item.kind === 'import') {
    return (
      <div className={`${className} overflow-hidden`}>
        <Sleeve name={item.title} />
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
      {p && <PlaylistTile playlist={p} />}
    </div>
  );
}

function GridCard({ item, large }: { item: Item; large?: boolean }) {
  const p = item.playlist;
  const own = usePlaylistCover(p?.urn, p?.artwork_url ?? p?.tracks?.[0]?.artwork_url);
  const cover = art(item.user ? item.user.avatar_url : own, large ? 't500x500' : 't300x300');
  return (
    <Link to={item.to} className="group block">
      <CoverArt round={item.kind === 'artist'} src={cover} alt={item.title} />
      <div className={item.kind === 'artist' ? 'text-center' : undefined}>
        <p
          className={`truncate text-white ${
            large
              ? 'mt-4 text-[24px] font-bold tracking-[-0.035em]'
              : 'mt-3 text-[14.5px] font-semibold'
          }`}
        >
          {item.title}
        </p>
        {/* Among the artists alone every line would say "artist". */}
        {item.kind !== 'artist' && (
          <p className={`mt-0.5 truncate text-white/62 ${large ? 'text-[14px]' : 'text-[13px]'}`}>
            {item.subtitle}
          </p>
        )}
      </div>
    </Link>
  );
}

function ListRow({ item }: { item: Item }) {
  return (
    <Link
      to={item.to}
      className="flex items-center gap-3 h-14 px-2 rounded-lg hover:bg-white/[0.05] transition-colors"
    >
      <Cover
        item={item}
        className={`w-11 h-11 shrink-0 ${item.kind === 'artist' ? 'rounded-full' : 'rounded-md'}`}
      />
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-medium text-white">{item.title}</span>
        <span className="block truncate text-[13px] text-white/62">{item.subtitle}</span>
      </span>
    </Link>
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
  const local = useKeptDislikes();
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
    <div className="px-8 pt-8 pb-10">
      <Link
        to="/library"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/60 hover:text-white mb-4"
      >
        <ArrowLeft size={15} />
        {t('sidebar.myLibrary')}
      </Link>
      <div className="mb-7">
        <PageTitle>{t('library.dislikes')}</PageTitle>
      </div>
      {tracks.length === 0 ? (
        <Nothing icon={<ThumbsDown size={40} />} title={t('library.noDislikes')} />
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
                className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-white/55 hover:text-white ui-icon cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
