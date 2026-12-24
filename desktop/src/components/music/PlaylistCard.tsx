import React from 'react';
import { useNavigate } from 'react-router-dom';
import { art, fc } from '../../lib/formatters';
import { type Playlist, usePlaylistCover } from '../../lib/hooks';
import { Heart, ListMusic } from '../../lib/icons';
import type { Track } from '../../stores/player';
import { usePlayerStore } from '../../stores/player';
import { CoverArt, PlayPip } from '../ui/CoverArt';

interface PlaylistCardProps {
  playlist: Playlist;
  /** Show play button, playlist type badge, likes count */
  showPlayback?: boolean;
}

export const PlaylistCard = React.memo(
  function PlaylistCard({ playlist, showPlayback }: PlaylistCardProps) {
    const navigate = useNavigate();
    const cover = art(
      usePlaylistCover(playlist.urn, playlist.artwork_url ?? playlist.tracks?.[0]?.artwork_url),
      't300x300',
    );

    const trackUrns = React.useMemo(
      () => new Set((playlist.tracks ?? []).map((t: Track) => t.urn)),
      [playlist.tracks],
    );
    const isPlayingFromThis = usePlayerStore(
      (s) =>
        !!showPlayback &&
        s.isPlaying &&
        s.currentTrack != null &&
        trackUrns.has(s.currentTrack.urn),
    );
    const isPausedFromThis = usePlayerStore(
      (s) =>
        !!showPlayback &&
        !s.isPlaying &&
        s.currentTrack != null &&
        trackUrns.has(s.currentTrack.urn),
    );

    const handlePlay = (e: React.MouseEvent) => {
      e.stopPropagation();
      const { play, pause, resume } = usePlayerStore.getState();
      if (isPlayingFromThis) {
        pause();
        return;
      }
      if (isPausedFromThis) {
        resume();
        return;
      }
      if (playlist.tracks && playlist.tracks.length > 0) {
        play(playlist.tracks[0], playlist.tracks);
      } else {
        navigate(`/playlist/${encodeURIComponent(playlist.urn)}`);
      }
    };

    return (
      <div
        className="group relative flex flex-col gap-3 cursor-pointer select-none"
        data-flies
        onClick={() => navigate(`/playlist/${encodeURIComponent(playlist.urn)}`)}
      >
        <CoverArt src={cover} alt={playlist.title}>
          {showPlayback && <PlayPip playing={isPlayingFromThis} onClick={handlePlay} />}

          {playlist.track_count != null && (
            <div className="absolute top-2 left-2 flex items-center gap-1.5 text-[11px] font-medium bg-black/70 text-white/90 px-2.5 py-1 rounded-full shadow-lg border border-white/[0.08]">
              <ListMusic size={11} />
              {playlist.track_count}
            </div>
          )}
        </CoverArt>

        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold text-white truncate leading-snug group-hover:text-white transition-colors duration-200">
            {playlist.title}
          </p>
          {showPlayback ? (
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[13px] text-white/60 first-letter:uppercase">
                {playlist.playlist_type || 'Playlist'}
              </span>
              {playlist.likes_count > 0 && (
                <span className="text-[13px] text-white/60 tabular-nums flex items-center gap-1">
                  <Heart size={10} className="text-white/55" />
                  {fc(playlist.likes_count)}
                </span>
              )}
            </div>
          ) : (
            <p className="text-[13px] text-white/60 truncate mt-0.5">
              {playlist.user?.username || 'Unknown'}
            </p>
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.playlist.urn === next.playlist.urn && prev.showPlayback === next.showPlayback,
);
