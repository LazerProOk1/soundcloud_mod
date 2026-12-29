import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { cancelPreload, preloadTrack } from '../../lib/audio';
import { fc } from '../../lib/formatters';
import { ListMusic, ListPlus } from '../../lib/icons';
import { recordClusterFeedback, setUrnCluster, useClusterFeedback } from '../../lib/recsFeedback';
import { useTrackCover } from '../../lib/track-cover';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { usePlayerStore } from '../../stores/player';
import { CoverArt, PlayPip } from '../ui/CoverArt';
import { AddToPlaylistDialog } from './AddToPlaylistDialog';
import { CacheBadge } from './CacheBadge';
import { LikeButton } from './LikeButton';
import { UploadKindDot } from './UploadKindDot';

interface TrackCardProps {
  track: Track;
  queue?: Track[];
}

export const TrackCard = React.memo(
  function TrackCard({ track, queue }: TrackCardProps) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { isThisPlaying, togglePlay: togglePlayRaw } = useTrackPlay(track, queue);
    const clusterId = useClusterFeedback();
    const togglePlay = React.useCallback(() => {
      if (clusterId) {
        setUrnCluster(track.urn, clusterId);
        recordClusterFeedback(clusterId, 'click');
      }
      togglePlayRaw();
    }, [clusterId, track.urn, togglePlayRaw]);
    const addToQueueNext = usePlayerStore((s) => s.addToQueueNext);
    const artwork = useTrackCover(track, 't300x300');
    const artistDisplay = useArtistDisplay(track);
    const displayTitle = useDisplayTitle(track);
    const isWanted = artistDisplay.availability !== 'indexed';

    const artistTarget =
      track.enrichment?.primary_artist?.id && artistDisplay.verified
        ? `/artist/${encodeURIComponent(track.enrichment.primary_artist.id)}`
        : track.user?.urn
          ? `/user/${encodeURIComponent(track.user.urn)}`
          : null;

    const handleAddToQueue = (e: React.MouseEvent) => {
      e.stopPropagation();
      addToQueueNext([track]);
    };

    return (
      <div
        onContextMenu={(e) => openTrackMenu(e, track)}
        className="group relative select-none"
        onMouseEnter={() => preloadTrack(track.urn)}
        onMouseLeave={cancelPreload}
      >
        <div onClick={togglePlay} className="cursor-pointer">
          <CoverArt src={artwork} alt={track.title}>
            <div className="absolute bottom-2.5 left-2.5 z-[3] flex items-center gap-1.5">
              {track.access === 'blocked' && (
                <span className="rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-amber-400">
                  Go+
                </span>
              )}
              <CacheBadge urn={track.urn} size={20} onCover />
            </div>

            <PlayPip
              playing={isThisPlaying}
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
            />

            {/* Like — top left (existing component) */}
            <LikeButton track={track} variant="overlay" />

            {/* Playlist + queue — top right */}
            <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-y-1 group-hover:translate-y-0">
              <AddToPlaylistDialog trackUrns={[track.urn]}>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className="press w-8 h-8 rounded-full flex items-center justify-center bg-black/55 text-white hover:bg-black/75 cursor-pointer"
                  title={t('playlist.addToPlaylist')}
                >
                  <ListPlus size={14} />
                </button>
              </AddToPlaylistDialog>
              <button
                type="button"
                onClick={handleAddToQueue}
                className="press w-8 h-8 rounded-full flex items-center justify-center bg-black/55 text-white hover:bg-black/75 cursor-pointer"
                title={t('player.addToQueue')}
              >
                <ListMusic size={14} />
              </button>
            </div>
          </CoverArt>
        </div>

        {/* ── Track info ─────────────────────────────────────────── */}
        <div className="mt-3 min-w-0">
          <p
            data-flies
            className={`text-[14.5px] font-semibold truncate leading-snug transition-colors duration-150 ${
              isWanted ? 'text-white/55' : 'text-white/90 cursor-pointer hover:text-white'
            }`}
            onClick={
              isWanted ? undefined : () => navigate(`/track/${encodeURIComponent(track.urn)}`)
            }
          >
            {displayTitle}
          </p>
          <p
            className={`text-[13px] truncate mt-0.5 flex items-center gap-1 transition-colors duration-150 ${
              isWanted ? 'text-white/55' : 'text-white/60 cursor-pointer hover:text-white'
            }`}
            onClick={artistTarget && !isWanted ? () => navigate(artistTarget) : undefined}
          >
            <UploadKindDot kind={artistDisplay.uploadKind} />
            <span className="truncate">{artistDisplay.primary}</span>
          </p>
          {isWanted ? (
            <p className="text-[12px] text-white/55 mt-1">
              {t('track.notFoundOnSc', 'not found on SoundCloud')}
            </p>
          ) : (
            track.playback_count != null && (
              <p className="text-[12px] text-white/55 mt-1 tabular-nums">
                {fc(track.playback_count)} {t('track.plays')}
              </p>
            )
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.track.urn === next.track.urn &&
    prev.track.title === next.track.title &&
    prev.track.artwork_url === next.track.artwork_url &&
    prev.track.duration === next.track.duration &&
    prev.track.access === next.track.access &&
    prev.track.user_favorite === next.track.user_favorite &&
    prev.track.enrichment?.primary_artist?.name === next.track.enrichment?.primary_artist?.name &&
    prev.track.enrichment?.upload_kind === next.track.enrichment?.upload_kind &&
    prev.track.enrichment?.availability === next.track.enrichment?.availability &&
    prev.queue === next.queue,
);
