import type React from 'react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { cancelPreload, preloadTrack } from '../../lib/audio';
import type { CatalogAlbum, CatalogArtist, SpotlightItem } from '../../lib/discover';
import { art, fc } from '../../lib/formatters';
import { ChevronRight } from '../../lib/icons';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { LikeButton } from '../music/LikeButton';
import { CoverArt } from '../ui/CoverArt';
import { HorizontalScroll } from '../ui/HorizontalScroll';
import { IceIcon } from '../ui/IceIcon';
import { ShelfSkeleton } from '../ui/ShelfSkeleton';
import { Sleeve } from '../ui/Sleeve';

/** Section of the catalogue: its title, controls on the right, and the content. */
export function CatalogSection({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 truncate pb-0.5 text-[28px] font-bold leading-tight tracking-[-0.04em] text-white">
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** A horizontal shelf that shows skeletons while loading. */
export function Shelf({ loading, children }: { loading: boolean; children: React.ReactNode }) {
  return <HorizontalScroll>{loading ? <ShelfSkeleton count={7} /> : children}</HorizontalScroll>;
}

/** Every ninth release of a mosaic is large: two rows with a big one in front of eight small. */
const isLead = (index: number) => index % 9 === 0;

/** Releases in two rows of different sizes that scroll to the side together. */
export function Mosaic({ loading, albums }: { loading: boolean; albums: CatalogAlbum[] }) {
  if (loading) return <Shelf loading>{null}</Shelf>;
  return (
    <HorizontalScroll className="!grid auto-cols-[164px] grid-flow-col grid-rows-2 !gap-x-5 !gap-y-6">
      {albums.map((album, i) => (
        <AlbumTile
          key={album.id}
          album={album}
          large={isLead(i)}
          className={isLead(i) ? 'col-span-2 row-span-2' : ''}
        />
      ))}
    </HorizontalScroll>
  );
}

/** One place of a genre chart. */
export const ChartRow = memo(function ChartRow({
  track,
  place,
  queue,
}: {
  track: Track;
  place: number;
  queue: Track[];
}) {
  const { t } = useTranslation();
  const { isThis, isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const cover = art(track.artwork_url, 't200x200');
  return (
    <div
      onDoubleClick={togglePlay}
      onMouseEnter={() => preloadTrack(track.urn)}
      onMouseLeave={cancelPreload}
      onContextMenu={(e) => openTrackMenu(e, track)}
      className={`group flex h-[76px] items-center gap-4 rounded-[14px] pr-4 select-none transition-colors duration-150 ${
        isThis ? 'bg-white/[0.07]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <span
        className={`w-14 shrink-0 text-center text-[30px] font-bold tracking-[-0.05em] tabular-nums ${
          place <= 3 ? 'text-white' : 'text-white/55'
        }`}
      >
        {place}
      </span>
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isThisPlaying ? t('track.pause') : t('track.play')}
        className="relative size-14 shrink-0 cursor-pointer overflow-hidden rounded-[10px] bg-white/[0.06]"
      >
        {cover ? (
          <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Sleeve name={title} />
        )}
        <span
          className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity duration-150 ${
            isThis ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          <IceIcon name={isThisPlaying ? 'pause' : 'play'} size={24} solid />
        </span>
      </button>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-[15px] font-semibold ${isThis ? 'text-accent' : 'text-white'}`}
        >
          {title}
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-white/62">{artist.primary}</span>
      </span>
      <span className="shrink-0 text-[13px] text-white/60 tabular-nums">
        {fc(track.playback_count)}
      </span>
      <LikeButton track={track} />
    </div>
  );
});

/** Pill row used for genres and tags. */
export function Pills<T extends string | number>({
  items,
  value,
  onChange,
  label = (v) => String(v),
}: {
  items: readonly T[];
  value: T | null;
  onChange: (v: T) => void;
  label?: (v: T) => string;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {items.map((item) => (
        <button
          key={String(item)}
          type="button"
          aria-pressed={value === item}
          onClick={() => onChange(item)}
          className={`press h-8 rounded-[10px] px-3.5 text-[13px] font-semibold capitalize cursor-pointer ${
            value === item
              ? 'ui-selected'
              : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.11] hover:text-white'
          }`}
        >
          {label(item)}
        </button>
      ))}
    </div>
  );
}

export const AlbumTile = memo(function AlbumTile({
  album,
  className = 'w-[180px] shrink-0',
  large,
}: {
  album: CatalogAlbum;
  className?: string;
  large?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const kind = t(`artist.kind.${album.type ?? 'album'}`, { defaultValue: album.type ?? '' });
  return (
    <div className={`group flex flex-col gap-3 cursor-pointer select-none ${className}`}>
      <button
        type="button"
        onClick={() => navigate(`/album/${encodeURIComponent(album.id)}`)}
        className="text-left cursor-pointer"
        title={album.title}
      >
        <CoverArt src={album.cover_url} alt={album.title} />
      </button>
      <div className="min-w-0 px-1">
        <button
          type="button"
          onClick={() => navigate(`/album/${encodeURIComponent(album.id)}`)}
          className={`block w-full truncate text-left leading-snug text-white cursor-pointer ${
            large ? 'text-[24px] font-bold tracking-[-0.035em]' : 'text-[14.5px] font-semibold'
          }`}
        >
          {album.title}
        </button>
        <p className="mt-0.5 truncate text-[13px] text-white/60">
          {album.primary_artist?.id ? (
            <button
              type="button"
              onClick={() => navigate(`/artist/${encodeURIComponent(album.primary_artist.id)}`)}
              className="hover:text-white/80 hover:underline cursor-pointer"
            >
              {album.primary_artist.name}
            </button>
          ) : (
            album.primary_artist?.name
          )}
          {`, ${kind}`}
          {large && album.release_year != null && ` ${album.release_year}`}
        </p>
      </div>
    </div>
  );
});

const MIN_LISTENERS = 100;

export const ArtistTile = memo(function ArtistTile({
  artist,
  className = 'w-[160px] shrink-0',
}: {
  artist: CatalogArtist;
  className?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const listeners = artist.monthly_listeners ?? 0;
  return (
    <button
      type="button"
      onClick={() => navigate(`/artist/${encodeURIComponent(artist.id)}`)}
      className={`group flex flex-col items-center gap-3 text-center cursor-pointer select-none ${className}`}
    >
      <span className="w-full">
        <CoverArt round src={artist.avatar_url} alt={artist.name} />
      </span>
      <div className="w-full min-w-0 px-1">
        <p className="truncate text-[14.5px] font-semibold text-white group-hover:text-white">
          {artist.name}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-white/60">
          {/* A handful of listeners reads as noise ("1 monthly listener"). */}
          {listeners >= MIN_LISTENERS
            ? t('discover.listeners', { value: fc(listeners) })
            : t('discover.artist')}
        </p>
      </div>
    </button>
  );
});

/** Wide spotlight card: big artwork with the name over a dark fade. */
export const SpotlightCard = memo(function SpotlightCard({ item }: { item: SpotlightItem }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isArtist = item.kind === 'artist';
  const id = isArtist ? item.artist.id : item.album.id;
  const title = isArtist ? item.artist.name : item.album.title;
  const image = isArtist ? item.artist.avatar_url : item.album.cover_url;
  const subtitle = isArtist
    ? t('discover.artist')
    : `${item.album.primary_artist?.name ?? ''}, ${t(`artist.kind.${item.album.type ?? 'album'}`, {
        defaultValue: item.album.type ?? '',
      })}`;
  return (
    <button
      type="button"
      onClick={() => navigate(`/${isArtist ? 'artist' : 'album'}/${encodeURIComponent(id)}`)}
      className="group relative h-[240px] w-[380px] shrink-0 overflow-hidden rounded-[20px] bg-white/[0.06] text-left cursor-pointer select-none"
    >
      {image ? (
        <img
          src={image}
          alt={title}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-[var(--ease-apple)] group-hover:scale-[1.04]"
        />
      ) : (
        <span className="absolute inset-0">
          <Sleeve name={title} />
        </span>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5">
        <p className="text-[13px] text-white/75">{subtitle}</p>
        <p className="mt-1 flex items-center gap-1 truncate text-[26px] font-bold leading-tight tracking-[-0.035em] text-white">
          <span className="truncate">{title}</span>
          <ChevronRight
            size={16}
            className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          />
        </p>
      </div>
    </button>
  );
});
