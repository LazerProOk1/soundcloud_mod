import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { TrackCard } from '../components/music/TrackCard';
import { HorizontalScroll } from '../components/ui/HorizontalScroll';
import { ShelfSkeleton } from '../components/ui/ShelfSkeleton';
import { Sleeve } from '../components/ui/Sleeve';
import { art } from '../lib/formatters';
import {
  type Playlist,
  useBatchTrackHydration,
  useFollowingTracks,
  useHistory,
  useLikedTracks,
  useMyPlaylists,
  usePlaylistCover,
} from '../lib/hooks';
import { Clock, Headphones, Heart, Music } from '../lib/icons';
import {
  getOfflineFollowingTracks,
  getOfflineLikedTracks,
  getRecentlyPlayed,
} from '../lib/offline-index';
import type { Track } from '../stores/player';
import { SoundWavePage } from './SoundWavePage';

/* ── Helpers ──────────────────────────────────────────────── */

/* ── Section Header ───────────────────────────────────────── */

function SectionHeader({
  title,
  onSeeAll,
}: {
  title: string;
  icon?: React.ReactNode;
  onSeeAll?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-end justify-between mb-4">
      <h2 className="text-[26px] font-bold tracking-[-0.035em] text-white">{title}</h2>
      {onSeeAll && (
        <button
          type="button"
          onClick={onSeeAll}
          className="ice-quiet -mr-3 h-9 px-3 text-[14px] cursor-pointer"
        >
          {t('common.seeAll')}
        </button>
      )}
    </div>
  );
}

/* ── Quick access tiles (liked, history, own playlists) ──── */

interface QuickTile {
  key: string;
  title: string;
  to: string;
  cover: string | null;
  icon?: React.ReactNode;
}

/** A shortcut lit by its own cover: the cover on the left, its colours over the whole tile. */
const Tile = React.memo(function Tile({ tile }: { tile: QuickTile }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(tile.to)}
      className="quick-tile flex h-[68px] items-center gap-4 rounded-[14px] pr-5 text-left cursor-pointer"
    >
      {tile.cover && <img src={tile.cover} alt="" aria-hidden className="quick-tile-light" />}
      <span className="relative h-full w-[68px] shrink-0 overflow-hidden">
        {tile.cover ? (
          <img src={tile.cover} alt="" className="h-full w-full object-cover" />
        ) : (
          <Sleeve name={tile.title} />
        )}
        {tile.icon && (
          <span className="absolute inset-0 grid place-items-center bg-black/45 text-white">
            {tile.icon}
          </span>
        )}
      </span>
      <span className="relative min-w-0 flex-1 truncate text-[15.5px] font-semibold tracking-[-0.01em]">
        {tile.title}
      </span>
    </button>
  );
});

/** Playlists without a cover of their own take the first track's. */
const PlaylistQuickTile = React.memo(function PlaylistQuickTile({ p }: { p: Playlist }) {
  const own = p.artwork_url ?? p.tracks?.[0]?.artwork_url;
  const cover = art(usePlaylistCover(p.urn, own), 't200x200');
  return (
    <Tile
      tile={{
        key: p.urn,
        title: p.title,
        to: `/playlist/${encodeURIComponent(p.urn)}`,
        cover,
      }}
    />
  );
});

const QuickTiles = React.memo(function QuickTiles({ liked }: { liked: Track[] }) {
  const { t } = useTranslation();
  const { playlists } = useMyPlaylists(50);
  const last = useHistory().entries[0];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Tile
        tile={{
          key: 'liked',
          title: t('library.likedTracks'),
          to: '/liked',
          cover: art(liked[0]?.artwork_url, 't200x200'),
          icon: <Heart size={26} fill="currentColor" />,
        }}
      />
      {playlists.slice(0, 4).map((p) => (
        <PlaylistQuickTile key={p.urn} p={p} />
      ))}
      <Tile
        tile={{
          key: 'history',
          title: t('home.recentlyPlayed', 'Recently Played'),
          to: '/history',
          cover: art(last?.artworkUrl, 't200x200'),
          icon: <Clock size={26} />,
        }}
      />
    </div>
  );
});

/* ── Recently played ──────────────────────────────────────── */

const RecentlyPlayedShelf = React.memo(function RecentlyPlayedShelf() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tracks, setTracks] = useState<Track[]>([]);

  useEffect(() => {
    getRecentlyPlayed()
      .then(setTracks)
      .catch(() => {});
  }, []);

  if (tracks.length === 0) return null;

  return (
    <section>
      <SectionHeader
        title={t('home.recentlyPlayed', 'Recently Played')}
        icon={<Headphones size={15} className="text-white/60" />}
        onSeeAll={() => navigate('/history')}
      />
      <HorizontalScroll>
        {tracks.map((track) => (
          <div key={track.urn} className="w-[180px] shrink-0">
            <TrackCard track={track} queue={tracks} />
          </div>
        ))}
      </HorizontalScroll>
    </section>
  );
});

/* ── Liked tracks ─────────────────────────────────────────── */

const LikedShelf = React.memo(function LikedShelf({
  likedTracks,
  isLoading,
}: {
  likedTracks: Track[];
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [offlineLiked, setOfflineLiked] = useState<Track[]>([]);

  useEffect(() => {
    getOfflineLikedTracks()
      .then(setOfflineLiked)
      .catch(() => {});
  }, []);

  const displayTracks = likedTracks.length > 0 ? likedTracks : offlineLiked;
  const showSkeleton = isLoading && displayTracks.length === 0;

  if (!showSkeleton && displayTracks.length === 0) return null;

  return (
    <section>
      <SectionHeader
        title={t('library.likedTracks')}
        icon={<Heart size={15} className="text-accent" />}
        onSeeAll={() => navigate('/liked')}
      />
      <HorizontalScroll>
        {showSkeleton ? (
          <ShelfSkeleton />
        ) : (
          displayTracks.map((track) => (
            <div key={track.urn} className="w-[180px] shrink-0">
              <TrackCard track={track} queue={displayTracks} />
            </div>
          ))
        )}
      </HorizontalScroll>
    </section>
  );
});

/* ── Following releases ───────────────────────────────────── */

const FollowingShelf = React.memo(function FollowingShelf({
  followingTracks,
  isLoading,
}: {
  followingTracks: Track[];
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const [offlineFollowing, setOfflineFollowing] = useState<Track[]>([]);

  useEffect(() => {
    getOfflineFollowingTracks()
      .then(setOfflineFollowing)
      .catch(() => {});
  }, []);

  const source = followingTracks.length > 0 ? followingTracks : offlineFollowing;
  // One card per release: tracks of the same album share artwork, keep the first.
  const displayTracks = useMemo(() => {
    const seen = new Set<string>();
    return source.filter((t) => {
      const key = t.artwork_url || t.urn;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [source]);
  const showSkeleton = isLoading && displayTracks.length === 0;

  if (!showSkeleton && displayTracks.length === 0) return null;

  return (
    <section>
      <SectionHeader
        title={t('home.freshReleases')}
        icon={<Music size={15} className="text-white/55" />}
      />
      <HorizontalScroll>
        {showSkeleton ? (
          <ShelfSkeleton />
        ) : (
          displayTracks.map((track) => (
            <div key={track.urn} className="w-[180px] shrink-0">
              <TrackCard track={track} queue={displayTracks} />
            </div>
          ))
        )}
      </HorizontalScroll>
    </section>
  );
});

/* ── Home Page ────────────────────────────────────────────── */

export function Home() {
  const likedTracksQuery = useLikedTracks(100);
  const followingQuery = useFollowingTracks(20);

  // Stable array identities: the hydration hook compares URN lists, but a brand-new
  // array on every render still rebuilds that comparison key.
  const likedTracks = useMemo(() => likedTracksQuery.tracks ?? [], [likedTracksQuery.tracks]);
  const followingTracks = useMemo(
    () => followingQuery.data?.collection ?? [],
    [followingQuery.data],
  );

  // Hydrate full metadata for liked + following tracks (may lack publisher_metadata)
  useBatchTrackHydration(likedTracks);
  useBatchTrackHydration(followingTracks);

  const likedShelfTracks = useMemo(() => likedTracks.slice(0, 50), [likedTracks]);

  return (
    <div>
      {/* One SoundWave: the full wave page is the top of Home (no separate home block). */}
      <SoundWavePage />

      <div className="px-8 pt-2 pb-6 space-y-9">
        <QuickTiles liked={likedTracks} />
        {/* Personal shelves: Recently Played -> Liked -> Fresh Releases */}
        <RecentlyPlayedShelf />
        <LikedShelf likedTracks={likedShelfTracks} isLoading={likedTracksQuery.isLoading} />
        <FollowingShelf followingTracks={followingTracks} isLoading={followingQuery.isLoading} />
      </div>
    </div>
  );
}
