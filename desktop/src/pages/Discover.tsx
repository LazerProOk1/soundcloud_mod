/**
 * Discover — the catalog page.
 *
 * Server catalog (`/discover/*`): spotlight, fresh releases, trending artists, popular albums,
 * releases by year, artists by style and the full browsable catalog. Next to it: genre charts
 * from SoundCloud search and personal shelves built from the user's likes and followings.
 * Every section hides itself when its data is missing, so the page never shows empty blocks.
 */
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  AlbumTile,
  ArtistTile,
  CatalogSection,
  ChartRow,
  Mosaic,
  Pills,
  Shelf,
  SpotlightCard,
} from '../components/discover/CatalogCards';
import { CoverWall, WALL_MIN } from '../components/discover/CoverWall';
import { TrackCard } from '../components/music/TrackCard';
import { Button } from '../components/ui/Button';
import { PageLight } from '../components/ui/PageLight';
import { Segmented } from '../components/ui/Segmented';
import { Skeleton } from '../components/ui/Skeleton';
import {
  type AlbumSort,
  type ArtistSort,
  fetchDiscoverRandom,
  useDiscoverAlbums,
  useDiscoverAlbumsByYear,
  useDiscoverArtists,
  useDiscoverSpotlight,
  useDiscoverSummary,
  useDiscoverTags,
  useGenreChart,
} from '../lib/discover';
import {
  CHART_GENRES,
  dedupeReleases,
  freshReleases,
  hasTrendSignal,
  spreadShelf,
} from '../lib/discover-utils';
import { art, fc } from '../lib/formatters';
import {
  useBatchTrackHydration,
  useDiscoverData,
  useFollowingTracks,
  useHistory,
  useLikedTracks,
  useRecommendedTracks,
  useRelatedPool,
} from '../lib/hooks';
import { AudioLines, Dices, Loader2 } from '../lib/icons';
import type { Track } from '../stores/player';

function TrackShelf({ tracks, loading }: { tracks: Track[]; loading: boolean }) {
  return (
    <Shelf loading={loading}>
      {tracks.map((track) => (
        <div key={track.urn} className="w-[180px] shrink-0">
          <TrackCard track={track} queue={tracks} />
        </div>
      ))}
    </Shelf>
  );
}

/* ── Hero ──────────────────────────────────────────────────── */

/** The wall takes at least this long to run up, so the choice is seen and not only waited for. */
const RUSH_MS = 1500;

function DiscoverHero() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: summary } = useDiscoverSummary();
  // The query of the popular albums shelf: the wall asks the server for nothing more.
  const { items } = useDiscoverAlbums('popular', 40);
  const albums = useMemo(() => dedupeReleases(items).filter((a) => a.cover_url), [items]);
  const [surprising, setSurprising] = useState(false);
  const [pointed, setPointed] = useState<string | null>(null);
  const wall = albums.length >= WALL_MIN;

  const surprise = async () => {
    if (surprising) return;
    setSurprising(true);
    const kind = Math.random() < 0.5 ? 'album' : 'artist';
    const [id] = await Promise.all([
      fetchDiscoverRandom(kind),
      new Promise((done) => setTimeout(done, wall ? RUSH_MS : 0)),
    ]);
    setSurprising(false);
    if (id) return navigate(`/${kind}/${encodeURIComponent(id)}`);
    // The server had nothing to say: any cover of the wall is a surprise too.
    const album = albums[Math.floor(Math.random() * albums.length)];
    if (album) navigate(`/album/${encodeURIComponent(album.id)}`);
  };

  return (
    <section
      className={`relative -mx-8 -mt-6 flex flex-col justify-end px-8 pt-16 ${wall ? 'min-h-[400px]' : ''}`}
    >
      <PageLight cover={art(pointed ?? albums[0]?.cover_url, 't300x300')} />
      {wall && <CoverWall albums={albums} rush={surprising} onPoint={setPointed} />}
      {/* Clicks beside the words go to the covers behind them. */}
      <div className="pointer-events-none relative max-w-[640px]">
        <h1 className="text-[clamp(52px,8vw,104px)] font-bold leading-[0.98] tracking-[-0.055em] text-white">
          {t('nav.discover')}
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-white/75">
          {summary
            ? t('discover.stats', {
                artists: fc(summary.artists_count),
                albums: fc(summary.albums_count),
              })
            : t('discover.subtitle')}
          {summary && summary.fresh_count > 0 && (
            <span className="block text-white/60">
              {t('discover.freshStat', {
                count: summary.fresh_count,
                days: summary.fresh_window_days,
              })}
            </span>
          )}
        </p>
        <div className="mt-7 flex flex-wrap gap-3 *:pointer-events-auto">
          {summary && (
            <Button kind="main" onClick={surprise} icon={<Dices size={19} />} className="px-6">
              {t('discover.surprise')}
            </Button>
          )}
          <Button
            onClick={() => navigate('/home')}
            icon={<AudioLines size={18} />}
            className="px-5"
          >
            {t('nav.soundwave')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/* ── Server catalog shelves ────────────────────────────────── */

/** Fewer monthly listeners than this and an artist doesn't get a spotlight card. */
const SPOTLIGHT_MIN = 10;

const SpotlightShelf = React.memo(function SpotlightShelf() {
  const { t } = useTranslation();
  const { data: raw = [], isLoading, isError } = useDiscoverSpotlight(24);
  // The server's picks include starred artists nobody listens to yet (0 listeners a month):
  // drop those, most listened first; albums stay. Too few left: no shelf.
  const data = useMemo(
    () =>
      raw
        .filter((x) => x.kind !== 'artist' || (x.artist.monthly_listeners ?? 0) >= SPOTLIGHT_MIN)
        .sort(
          (a, b) =>
            (b.kind === 'artist' ? (b.artist.monthly_listeners ?? 0) : 0) -
            (a.kind === 'artist' ? (a.artist.monthly_listeners ?? 0) : 0),
        )
        .slice(0, 12),
    [raw],
  );
  if (isError || (!isLoading && data.length < 3)) return null;
  return (
    <CatalogSection title={t('discover.spotlight')}>
      <Shelf loading={isLoading}>
        {data.map((item) => (
          <SpotlightCard
            key={item.kind === 'artist' ? `a${item.artist.id}` : `l${item.album.id}`}
            item={item}
          />
        ))}
      </Shelf>
    </CatalogSection>
  );
});

const AlbumShelf = React.memo(function AlbumShelf({
  sort,
  title,
}: {
  sort: AlbumSort;
  title: string;
}) {
  const { items, isLoading, isError } = useDiscoverAlbums(sort, 40);
  const albums = useMemo(() => dedupeReleases(items), [items]);
  if (isError || (!isLoading && albums.length === 0)) return null;
  return (
    <CatalogSection title={title}>
      <Shelf loading={isLoading}>
        {albums.map((album) => (
          <AlbumTile key={album.id} album={album} />
        ))}
      </Shelf>
    </CatalogSection>
  );
});

/**
 * Fresh releases by release date: the server's `recent` sort means recently indexed, which
 * brought albums from 2017. Current and last year's buckets plus the recent list, filtered to
 * the last 12 months and sorted newest first.
 */
const FreshShelf = React.memo(function FreshShelf() {
  const { t } = useTranslation();
  const recent = useDiscoverAlbums('recent', 40);
  const byYear = useDiscoverAlbumsByYear(6, 20);
  const albums = useMemo(
    () =>
      freshReleases(
        [...(byYear.data ?? []).slice(0, 2).flatMap((b) => b.items), ...recent.items],
        new Date(),
      ),
    [byYear.data, recent.items],
  );
  const isLoading = recent.isLoading || byYear.isLoading;
  if (!isLoading && albums.length === 0) return null;
  return (
    <CatalogSection title={t('discover.freshReleases')}>
      <Mosaic loading={isLoading} albums={albums} />
    </CatalogSection>
  );
});

/**
 * Trending artists, or popular ones when the trending list carries no signal (everyone with the
 * same score and a listener or two, which only sorted them by name).
 */
const TrendingShelf = React.memo(function TrendingShelf() {
  const { t } = useTranslation();
  const trending = useDiscoverArtists('trending');
  const flat = !trending.isLoading && !hasTrendSignal(trending.items);
  const popular = useDiscoverArtists('popular', undefined, 40);
  const q = flat ? popular : trending;
  if (q.isError || (!q.isLoading && q.items.length === 0)) return null;
  return (
    <CatalogSection title={t(flat ? 'discover.popularArtists' : 'discover.trendingArtists')}>
      <Shelf loading={q.isLoading}>
        {q.items.map((artist) => (
          <ArtistTile key={artist.id} artist={artist} />
        ))}
      </Shelf>
    </CatalogSection>
  );
});

const YearShelf = React.memo(function YearShelf() {
  const { t } = useTranslation();
  const { data: buckets = [], isLoading, isError } = useDiscoverAlbumsByYear(6, 20);
  const [year, setYear] = useState<number | null>(null);
  const years = useMemo(() => buckets.map((b) => b.year), [buckets]);
  const selected = year != null && years.includes(year) ? year : (years[0] ?? null);
  const albums = useMemo(
    () => dedupeReleases(buckets.find((b) => b.year === selected)?.items ?? []),
    [buckets, selected],
  );
  if (isError || (!isLoading && buckets.length === 0)) return null;
  return (
    <CatalogSection title={t('discover.byYear')}>
      <div className="mb-5 flex flex-wrap gap-x-6 gap-y-1">
        {years.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={selected === item}
            onClick={() => setYear(item)}
            className={`text-[40px] font-bold leading-tight tracking-[-0.05em] tabular-nums transition-colors cursor-pointer ${
              selected === item ? 'text-white' : 'text-white/55 hover:text-white/80'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      <Shelf loading={isLoading}>
        {albums.map((album) => (
          <AlbumTile key={album.id} album={album} />
        ))}
      </Shelf>
    </CatalogSection>
  );
});

const TagArtists = React.memo(function TagArtists() {
  const { t } = useTranslation();
  const { data: tags = [], isError: tagsError } = useDiscoverTags(14);
  const [tag, setTag] = useState<string | null>(null);
  const ids = useMemo(() => tags.map((x) => x.id), [tags]);
  const selected = tag != null && ids.includes(tag) ? tag : (ids[0] ?? null);
  const labels = useMemo(() => new Map(tags.map((x) => [x.id, x.label])), [tags]);
  const { items, isLoading } = useDiscoverArtists('popular', selected ?? undefined);
  if (tagsError || ids.length === 0) return null;
  return (
    <CatalogSection title={t('discover.byTag')}>
      <Pills items={ids} value={selected} onChange={setTag} label={(id) => labels.get(id) ?? id} />
      <Shelf loading={isLoading}>
        {items.map((artist) => (
          <ArtistTile key={artist.id} artist={artist} />
        ))}
      </Shelf>
    </CatalogSection>
  );
});

/* ── Genre charts (SoundCloud search, ranked by plays) ─────── */

const GenreCharts = React.memo(function GenreCharts() {
  const { t } = useTranslation();
  const [genre, setGenre] = useState<string>(CHART_GENRES[0]);
  const { data: tracks = [], isLoading, isError } = useGenreChart(genre, 10);
  return (
    <CatalogSection title={t('discover.charts')}>
      <Pills items={CHART_GENRES} value={genre} onChange={setGenre} />
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" rounded="sm" />
          ))}
        </div>
      ) : isError || tracks.length === 0 ? (
        <p className="py-6 text-[13px] text-white/55">{t('discover.chartEmpty')}</p>
      ) : (
        <div className="grid grid-flow-row gap-x-6 min-[1100px]:grid-flow-col min-[1100px]:grid-cols-2 min-[1100px]:grid-rows-5">
          {tracks.map((track, i) => (
            <ChartRow key={track.urn} track={track} place={i + 1} queue={tracks} />
          ))}
        </div>
      )}
    </CatalogSection>
  );
});

/* ── Personal shelves (from likes and followings) ──────────── */

/** Tracks in the listening history: personal shelves move them to the end. */
function usePlayedUrns(): Set<string> {
  const { entries } = useHistory();
  return useMemo(() => new Set(entries.map((e) => e.scTrackId)), [entries]);
}

const RecommendedShelf = React.memo(function RecommendedShelf({
  likedTracks,
}: {
  likedTracks: Track[];
}) {
  const { t } = useTranslation();
  const { data: pool, isLoading } = useRelatedPool(likedTracks);
  const played = usePlayedUrns();
  const picked = useRecommendedTracks(pool, 40);
  const tracks = useMemo(() => spreadShelf(picked, played), [picked, played]);
  if (!isLoading && tracks.length === 0) return null;
  return (
    <CatalogSection title={t('home.recommended')}>
      <TrackShelf tracks={tracks} loading={isLoading} />
    </CatalogSection>
  );
});

const YourGenres = React.memo(function YourGenres({ likedTracks }: { likedTracks: Track[] }) {
  const { t } = useTranslation();
  const { data: pool, isLoading } = useRelatedPool(likedTracks);
  const discoverData = useDiscoverData(pool, likedTracks);
  const [activeGenre, setActiveGenre] = useState<string | null>(null);
  const genres = useMemo(() => discoverData.map((d) => d.genre), [discoverData]);
  const selected = activeGenre && genres.includes(activeGenre) ? activeGenre : (genres[0] ?? null);
  const tracks = useMemo(
    () => discoverData.find((d) => d.genre === selected)?.tracks ?? [],
    [discoverData, selected],
  );
  if (!isLoading && genres.length === 0) return null;
  return (
    <CatalogSection title={t('discover.yourGenres')}>
      {genres.length > 0 && <Pills items={genres} value={selected} onChange={setActiveGenre} />}
      <TrackShelf tracks={tracks} loading={isLoading} />
    </CatalogSection>
  );
});

const FollowingShelf = React.memo(function FollowingShelf() {
  const { t } = useTranslation();
  const { data, isLoading } = useFollowingTracks(30);
  const played = usePlayedUrns();
  const tracks = useMemo(() => spreadShelf(data?.collection ?? [], played), [data, played]);
  if (!isLoading && tracks.length === 0) return null;
  return (
    <CatalogSection title={t('discover.following')}>
      <TrackShelf tracks={tracks} loading={isLoading} />
    </CatalogSection>
  );
});

/* ── Full catalog grid ─────────────────────────────────────── */

type BrowseTab = 'albums' | 'artists';
type BrowseSort = 'popular' | 'recent' | 'trending' | 'az';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-5 gap-y-7';

function BrowseAlbums({ sort }: { sort: AlbumSort }) {
  const q = useDiscoverAlbums(sort, 60);
  const albums = useMemo(() => dedupeReleases(q.items), [q.items]);
  return (
    <BrowseGrid
      loading={q.isLoading}
      more={q.hasNextPage}
      fetching={q.isFetchingNextPage}
      onMore={() => q.fetchNextPage()}
    >
      {albums.map((a) => (
        <AlbumTile key={a.id} album={a} className="min-w-0" />
      ))}
    </BrowseGrid>
  );
}

function BrowseArtists({ sort }: { sort: ArtistSort }) {
  const q = useDiscoverArtists(sort, undefined, 60);
  return (
    <BrowseGrid
      loading={q.isLoading}
      more={q.hasNextPage}
      fetching={q.isFetchingNextPage}
      onMore={() => q.fetchNextPage()}
    >
      {q.items.map((a) => (
        <ArtistTile key={a.id} artist={a} className="min-w-0" />
      ))}
    </BrowseGrid>
  );
}

function BrowseGrid({
  loading,
  more,
  fetching,
  onMore,
  children,
}: {
  loading: boolean;
  more: boolean;
  fetching: boolean;
  onMore: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div className={GRID}>
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="aspect-square w-full" rounded="lg" />
        ))}
      </div>
    );
  }
  return (
    <>
      <div className={GRID}>{children}</div>
      {more && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={onMore}
            disabled={fetching}
            className="press inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.07] px-5 text-[13px] font-semibold text-white/85 hover:bg-white/[0.12] hover:text-white cursor-pointer"
          >
            {fetching && <Loader2 size={15} className="animate-spin" />}
            {t('discover.showMore')}
          </button>
        </div>
      )}
    </>
  );
}

function FullCatalog() {
  const { t } = useTranslation();
  const { data: summary, isError } = useDiscoverSummary();
  const [tab, setTab] = useState<BrowseTab>('albums');
  const [sort, setSort] = useState<BrowseSort>('popular');
  if (isError || !summary) return null;

  const sorts: { id: BrowseSort; label: string }[] =
    tab === 'albums'
      ? [
          { id: 'popular', label: t('discover.sortPopular') },
          { id: 'recent', label: t('discover.sortRecent') },
          { id: 'az', label: t('discover.sortAz') },
        ]
      : [
          { id: 'popular', label: t('discover.sortPopular') },
          { id: 'trending', label: t('discover.sortTrending') },
          { id: 'az', label: t('discover.sortAz') },
        ];
  const activeSort = sorts.some((s) => s.id === sort) ? sort : 'popular';

  return (
    <CatalogSection
      title={t('discover.browse')}
      right={
        <div className="flex flex-wrap gap-2">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { id: 'albums', label: `${t('discover.albums')} ${fc(summary.albums_count)}` },
              { id: 'artists', label: `${t('discover.artists')} ${fc(summary.artists_count)}` },
            ]}
          />
          <Segmented value={activeSort} onChange={setSort} options={sorts} />
        </div>
      }
    >
      {tab === 'albums' ? (
        <BrowseAlbums sort={activeSort as AlbumSort} />
      ) : (
        <BrowseArtists sort={activeSort as ArtistSort} />
      )}
    </CatalogSection>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

export function Discover() {
  const { t } = useTranslation();
  const likedQuery = useLikedTracks(100);
  const likedTracks = useMemo(() => likedQuery.tracks, [likedQuery.tracks]);
  useBatchTrackHydration(likedTracks);

  return (
    <div className="space-y-14 px-8 pt-6 pb-8">
      <DiscoverHero />
      <SpotlightShelf />
      <FreshShelf />
      <GenreCharts />
      <RecommendedShelf likedTracks={likedTracks} />
      <TrendingShelf />
      <AlbumShelf sort="popular" title={t('discover.popularAlbums')} />
      <YearShelf />
      <TagArtists />
      <YourGenres likedTracks={likedTracks} />
      <FollowingShelf />
      <FullCatalog />
    </div>
  );
}
