import React from 'react';
import { useTranslation } from 'react-i18next';
import { cancelPreload, preloadTrack } from '../../lib/audio';
import { dur } from '../../lib/formatters';
import { Trash2 } from '../../lib/icons';
import { useTrackCover } from '../../lib/track-cover';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { IceIcon } from '../ui/IceIcon';
import { NowLight, NowTime, PlayingMark } from '../ui/PlayingMark';
import { Sleeve } from '../ui/Sleeve';
import { CacheBadge } from './CacheBadge';
import { LikeButton } from './LikeButton';

export const TRACK_GRID = 'grid-cols-[32px_minmax(0,1fr)_minmax(0,0.7fr)_40px_56px]';
export const TRACK_GRID_NO_ALBUM = 'grid-cols-[32px_minmax(0,1fr)_40px_56px]';

/** Album title of a track, or '' (shown in the album column). */
export function trackAlbum(track: Track): string {
  return track.enrichment?.album?.title ?? track.publisher_metadata?.album_title ?? '';
}

/** One row of a Spotify-style track table: #, cover + title/artist, album, like, length. */
export const TrackTableRow = React.memo(function TrackTableRow({
  track,
  index,
  queue,
  onRemove,
  removeLabel,
  noAlbum,
}: {
  track: Track;
  index: number;
  queue: Track[];
  /** Shows a remove button on hover (own playlists). */
  onRemove?: (track: Track) => void;
  removeLabel?: string;
  /** The list hides its album column (hardly any track has one). */
  noAlbum?: boolean;
}) {
  const { t } = useTranslation();
  const { isThis, isThisPlaying, togglePlay } = useTrackPlay(track, queue, index);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const cover = useTrackCover(track, 't67x67');
  const album = trackAlbum(track);

  return (
    <div
      onDoubleClick={togglePlay}
      onMouseEnter={() => preloadTrack(track.urn)}
      onMouseLeave={cancelPreload}
      onContextMenu={(e) => openTrackMenu(e, track)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 56px' }}
      className={`group grid ${noAlbum ? TRACK_GRID_NO_ALBUM : TRACK_GRID} items-center gap-4 px-4 h-14 rounded-[10px] select-none transition-colors duration-150 ${
        isThis ? 'now-row' : 'hover:bg-white/[0.04]'
      }`}
    >
      {isThis && <NowLight cover={cover} />}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={t(isThisPlaying ? 'track.pause' : 'track.play')}
        className={`w-8 h-8 flex items-center justify-center text-[13px] tabular-nums cursor-pointer ${isThis ? 'text-white' : 'text-white/55'}`}
      >
        <span className="flex group-hover:hidden">
          {isThis ? <PlayingMark playing={isThisPlaying} /> : index + 1}
        </span>
        <span className="hidden text-white group-hover:flex">
          <IceIcon name={isThisPlaying ? 'pause' : 'play'} size={18} solid />
        </span>
      </button>

      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-md overflow-hidden bg-white/[0.06] shrink-0">
          {cover ? (
            <img
              src={cover}
              alt=""
              className="w-full h-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <Sleeve name={track.title} />
          )}
        </div>
        <div className="min-w-0">
          <p
            className={`truncate text-[14.5px] text-white ${isThis ? 'font-bold' : 'font-medium'}`}
          >
            {title}
          </p>
          <p
            className={`flex items-center gap-1.5 text-[13px] ${isThis ? 'text-white/80' : 'text-white/55'}`}
          >
            <CacheBadge urn={track.urn} />
            <span className="truncate">{artist.primary}</span>
          </p>
        </div>
      </div>

      {!noAlbum && <p className="truncate text-[13px] text-white/55">{album}</p>}

      <LikeButton track={track} />

      {onRemove ? (
        <span className="flex items-center justify-end">
          <span className="text-[13px] tabular-nums text-white/55 group-hover:hidden">
            {isThis ? <NowTime /> : dur(track.duration)}
          </span>
          <button
            type="button"
            onClick={() => onRemove(track)}
            title={removeLabel}
            className="hidden group-hover:flex w-8 h-8 items-center justify-center rounded-full text-white/62 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </span>
      ) : (
        <span className="text-right text-[13px] tabular-nums text-white/55">
          {isThis ? <NowTime /> : dur(track.duration)}
        </span>
      )}
    </div>
  );
});
