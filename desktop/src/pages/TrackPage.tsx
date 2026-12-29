import { useQuery } from '@tanstack/react-query';
import React, { useCallback, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { SoundWaveSimilarBlock } from '../components/music/soundwave/similar-block';
import { TrackHero } from '../components/track/TrackHero';
import { TrackSide } from '../components/track/TrackSide';
import { TrackTalk } from '../components/track/TrackTalk';
import { TrackWave } from '../components/track/TrackWave';
import { useTrackCover } from '../lib/track-cover';
import '../components/track/track.css';
import { PageLight } from '../components/ui/PageLight';
import { PageFailed, PageWait } from '../components/ui/Waiting';
import { useArtworkColor } from '../hooks/useArtworkColor';
import { api } from '../lib/api';
import { seek } from '../lib/audio';
import { coverLight } from '../lib/cover-light';
import { useRelatedTracks, useTrackComments } from '../lib/hooks';
import { playFrom, useTrackPlay } from '../lib/useTrackPlay';
import { type Track, usePlayerStore } from '../stores/player';

const Song = React.memo(function Song({ track }: { track: Track }) {
  const cover = useTrackCover(track, 't500x500');
  const colors = useArtworkColor(cover);
  const light = useMemo(() => coverLight(colors), [colors]);
  const { data: related } = useRelatedTracks(track.urn, 10);
  const queue = useMemo(
    () => (related?.collection.length ? [track, ...related.collection] : undefined),
    [track, related],
  );
  const { isThis, isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const { comments, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = useTrackComments(
    track.urn,
  );
  const more = useMemo(
    () => ({ has: hasNextPage, fetching: isFetchingNextPage, fetch: () => void fetchNextPage() }),
    [hasNextPage, isFetchingNextPage, fetchNextPage],
  );

  /** Plays the song from a moment of it, whatever is playing now. */
  const hear = useCallback(
    (seconds: number) => {
      if (isThis) {
        seek(seconds);
        usePlayerStore.getState().resume();
      } else playFrom(track, queue, seconds);
    },
    [isThis, track, queue],
  );

  return (
    <div className="relative">
      <PageLight cover={cover} />
      <div className="person-page track-page">
        <TrackHero track={track} playing={isThisPlaying} onPlay={togglePlay} />
        <TrackWave track={track} current={isThis} light={light} comments={comments} onSeek={hear} />
        <SoundWaveSimilarBlock trackUrn={track.urn} />
        <div className="track-columns">
          <TrackTalk
            track={track}
            comments={comments}
            loading={isLoading}
            more={more}
            onMoment={hear}
          />
          <TrackSide track={track} />
        </div>
      </div>
    </div>
  );
});

export const TrackPage = React.memo(() => {
  const { urn } = useParams<{ urn: string }>();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['track', urn],
    queryFn: () => api<Track>(`/tracks/${encodeURIComponent(urn!)}`),
    enabled: !!urn,
    staleTime: 30_000,
  });
  if (isLoading) return <PageWait />;
  if (!data) return <PageFailed onRetry={() => void refetch()} />;
  return <Song key={data.urn} track={data} />;
});
