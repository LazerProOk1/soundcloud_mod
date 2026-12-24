import React, { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { art } from '../../lib/formatters';
import {
  type Playlist,
  useLikedTracks,
  useMyLikedPlaylists,
  useMyPlaylists,
  usePlaylistCover,
} from '../../lib/hooks';
import { Clock, Download, Heart, Library, PanelLeftClose, Plus } from '../../lib/icons';
import { useAuthStore } from '../../stores/auth';
import { useCachedUrnsStore } from '../../stores/cached-urns';
import { importCounts, useImportsStore } from '../../stores/imports';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { NewPlaylist } from '../playlist/NewPlaylist';
import { Avatar } from '../ui/Avatar';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import { useHighlight } from '../ui/useHighlight';
import { RowsWait } from '../ui/Waiting';

/**
 * "My library" sidebar (Spotify / Justify style): top-level navigation lives in the
 * titlebar, the sidebar only lists the user's music: wave, likes, history and offline with thin
 * icons, playlists with their covers.
 */

interface RowProps {
  to: string;
  title: string;
  subtitle?: string;
  /** Quiet number at the end of the row. */
  count?: number;
  collapsed: boolean;
  /** Thin icon of a list the app keeps itself; playlists have a `tile` with their cover. */
  icon?: React.ReactNode;
  tile?: React.ReactNode;
}

const Row = React.memo(function Row({
  to,
  title,
  subtitle,
  count,
  collapsed,
  icon,
  tile,
}: RowProps) {
  const location = useLocation();
  // Match path *and* query (?tab=likes vs ?tab=history both live on /library).
  const [path, query = ''] = to.split('?');
  const isActive =
    location.pathname === path && (!query || location.search.replace(/^\?/, '').includes(query));
  return (
    <Link
      to={to}
      title={collapsed ? title : undefined}
      aria-current={isActive ? 'page' : undefined}
      className={`group flex shrink-0 items-center gap-3 rounded-[12px] px-2 transition-colors duration-150 hover:text-white ${
        icon ? 'h-11' : 'h-14'
      } ${collapsed ? 'justify-center' : ''} ${isActive ? 'text-white' : 'text-white/75'}`}
    >
      {icon ? (
        <span className="flex w-10 shrink-0 justify-center">{icon}</span>
      ) : (
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-[8px] bg-white/[0.06]">
          {tile}
        </div>
      )}
      {!collapsed && (
        <div className="min-w-0 flex-1">
          <p className={`truncate text-[14.5px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
            {title}
          </p>
          {subtitle && <p className="truncate text-[12.5px] text-white/62">{subtitle}</p>}
        </div>
      )}
      {!collapsed && !!count && (
        <span className="pr-1.5 text-[12.5px] tabular-nums text-white/62">{count}</span>
      )}
    </Link>
  );
});

export const Sidebar = React.memo(() => {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const cachedCount = useCachedUrnsStore((s) => s.urns.size);
  // Same list and rule as the likes page: SoundCloud's profile count skips private and removed
  // uploads, so once every page is in, the list length is the count.
  const likes = useLikedTracks();
  const likedCount =
    likes.hasNextPage || likes.isLoading
      ? Math.max(user?.public_favorites_count ?? 0, likes.tracks.length)
      : likes.tracks.length;
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const { playlists: own, isLoading } = useMyPlaylists();
  const showLiked = useSettingsStore((s) => s.sidebarLikedPlaylists);
  const { playlists: liked } = useMyLikedPlaylists();
  const imports = useImportsStore((s) => s.jobs);
  // Own playlists first, then liked ones (a liked own playlist is listed once).
  const playlists = useMemo(() => {
    if (!showLiked) return own.map((p) => ({ p, mine: true }));
    const seen = new Set(own.map((p) => p.urn));
    return [
      ...own.map((p) => ({ p, mine: true })),
      ...liked.filter((p) => !seen.has(p.urn)).map((p) => ({ p, mine: false })),
    ];
  }, [own, liked, showLiked]);

  const rowsRef = useRef<HTMLDivElement>(null);
  useHighlight(rowsRef, 'a');

  return (
    <aside
      data-ui="sidebar"
      className="shrink-0 flex flex-col overflow-hidden transition-[width] duration-300 ease-[var(--ease-spring)]"
      style={{ width: collapsed ? 72 : 264 }}
    >
      {/* "My library": the icon collapses the panel, the title opens the library page. */}
      {/* The same columns as the rows below: the icon over the icons, the title over the titles. */}
      <div className="mx-2 mt-1 mb-1 flex h-12 items-center gap-3 px-2">
        <button
          type="button"
          onClick={toggleSidebar}
          title={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          className="group relative h-10 w-10 shrink-0 rounded-[12px] flex items-center justify-center text-white/85 hover:text-white ui-icon cursor-pointer"
        >
          <Library size={20} className="absolute transition-opacity group-hover:opacity-0" />
          <PanelLeftClose
            size={20}
            className={`absolute opacity-0 transition-[opacity,transform] duration-300 ease-[var(--ease-spring)] group-hover:opacity-100 ${
              collapsed ? 'rotate-180' : ''
            }`}
          />
        </button>
        {!collapsed && (
          <NavLink
            to="/library"
            className={({ isActive }) =>
              `flex h-10 min-w-0 flex-1 items-center text-[17px] font-bold tracking-[-0.02em] transition-colors ${
                isActive ? 'text-white' : 'text-white/90 hover:text-white'
              }`
            }
          >
            {t('sidebar.myLibrary')}
          </NavLink>
        )}
      </div>

      <div
        ref={rowsRef}
        className="fade-end flex-1 overflow-y-auto scrollbar-hide px-2 pb-6 flex flex-col gap-px"
      >
        <Row
          to="/home"
          title={t('nav.soundwave')}
          collapsed={collapsed}
          icon={<IceIcon name="wave" size={21} live={isPlaying} />}
        />
        <Row
          to="/liked"
          title={t('library.likedTracks')}
          count={likedCount}
          collapsed={collapsed}
          icon={<Heart size={21} />}
        />
        <Row
          to="/history"
          title={t('library.history')}
          collapsed={collapsed}
          icon={<Clock size={21} />}
        />
        <Row
          to="/offline"
          title={t('nav.offline')}
          count={cachedCount}
          collapsed={collapsed}
          icon={<Download size={21} />}
        />

        {!collapsed && (
          <div className="flex items-center justify-between pt-4 pr-1 pb-1 pl-4 text-[13px] font-medium text-white/62">
            {t('library.playlists')}
            <NewPlaylist>
              <button
                type="button"
                title={t('playlist.newPlaylist')}
                aria-label={t('playlist.newPlaylist')}
                className="ui-icon flex size-8 items-center justify-center rounded-full hover:text-white cursor-pointer"
              >
                <Plus size={17} />
              </button>
            </NewPlaylist>
          </div>
        )}
        {imports.map((job) => {
          const c = importCounts(job);
          return (
            <Row
              key={job.id}
              to={`/import/${job.id}`}
              title={job.title}
              subtitle={
                job.status === 'done'
                  ? t('import.sidebarDone', { found: c.found, total: c.total })
                  : t('import.sidebarProgress', { done: c.done, total: c.total })
              }
              collapsed={collapsed}
              tile={
                <div className="flex h-full w-full items-center justify-center text-white/60">
                  <Download size={17} />
                </div>
              }
            />
          );
        })}
        {isLoading && !collapsed && (
          <div className="-mx-2">
            <RowsWait count={3} />
          </div>
        )}
        {playlists.map(({ p, mine }) => (
          <Row
            key={p.urn}
            to={`/playlist/${encodeURIComponent(p.urn)}`}
            title={p.title}
            subtitle={
              mine
                ? t('sidebar.playlistTracks', { count: p.track_count ?? 0 })
                : t('sidebar.playlistBy', { name: p.user?.username ?? '' })
            }
            collapsed={collapsed}
            tile={<PlaylistTile playlist={p} />}
          />
        ))}
      </div>

      {user && (
        <div className="px-2 pt-1">
          <NavLink
            to={`/user/${encodeURIComponent(user.urn)}`}
            title={collapsed ? user.username : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 h-12 px-2 rounded-[12px] transition-colors ${
                collapsed ? 'justify-center' : ''
              } ${isActive ? 'ui-row-active' : 'hover:bg-white/[0.05]'}`
            }
          >
            <span className="flex w-10 shrink-0 justify-center">
              <Avatar src={user.avatar_url} alt={user.username} size={30} />
            </span>
            {!collapsed && (
              <span className="text-[14px] text-white/85 truncate font-medium">
                {user.username}
              </span>
            )}
          </NavLink>
        </div>
      )}
    </aside>
  );
});

/** Playlist artwork; playlists without their own cover use the first track's art. */
export function PlaylistTile({ playlist: p }: { playlist: Playlist }) {
  const own = p.artwork_url ?? p.tracks?.[0]?.artwork_url;
  const cover = art(usePlaylistCover(p.urn, own), 't200x200');
  return cover ? (
    <img src={cover} alt="" className="w-full h-full object-cover" loading="lazy" />
  ) : (
    <Sleeve name={p.title} />
  );
}
