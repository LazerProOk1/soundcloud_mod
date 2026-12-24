import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioLines, Play } from '../../../lib/icons';
import { ClusterFeedbackProvider } from '../../../lib/recsFeedback';
import { usePlayerStore } from '../../../stores/player';
import { Button } from '../../ui/Button';
import { HorizontalScroll } from '../../ui/HorizontalScroll';
import { Segmented } from '../../ui/Segmented';
import { CardsWait, Nothing } from '../../ui/Waiting';
import { type ClusterId, NeighborCard, useClusterWave } from '../cluster';
import { TrackCard } from '../TrackCard';
import { useInfiniteWave } from './use-infinite-wave';

const ORDER: ClusterId[] = ['wave', 'same_artist', 'same_vibe', 'featured_with', 'fans_also'];

/** What to hear after a track: one shelf, and a switch for the kind of likeness. */
export const SoundWaveSimilarBlock = React.memo(function SoundWaveSimilarBlock({
  trackUrn,
}: {
  trackUrn: string;
}) {
  const { t } = useTranslation();
  const trackId = trackUrn.split(':').pop() ?? '';
  const { data, isLoading } = useClusterWave({
    queryKey: ['cluster-wave', 'similar', trackId],
    url: trackId ? `/recommendations/similar/${encodeURIComponent(trackId)}` : null,
  });
  const clusters = useMemo(
    () =>
      ORDER.flatMap((id) => data?.clusters.filter((c) => c.id === id) ?? [])
        .map((c) => ({ ...c, tracks: c.tracks.filter((track) => track.urn !== trackUrn) }))
        .filter((c) => c.tracks.length > 0),
    [data, trackUrn],
  );
  const [chosen, setChosen] = useState<ClusterId>('wave');
  const shown = clusters.find((c) => c.id === chosen) ?? clusters[0];
  const wave = clusters.find((c) => c.id === 'wave');

  useInfiniteWave({
    enabled: !!trackId,
    seedKind: 'track',
    seedId: trackId,
    initialTracks: wave?.tracks ?? [],
    initialCursor: null,
  });

  const feedback = useMemo(() => ({ clusterId: String(shown?.id) }), [shown?.id]);
  /** The artists the song's own artist has recorded with, each with a track. */
  const neighbors = useMemo(() => {
    if (shown?.id !== 'featured_with') return null;
    const byId = new Map(shown.tracks.map((track) => [track.urn.split(':').pop(), track]));
    return shown.neighbors?.flatMap((neighbor) => {
      const track = byId.get(String(neighbor.track_id));
      return track ? [{ neighbor, track }] : [];
    });
  }, [shown]);

  if (isLoading) {
    return (
      <section>
        <h2 className="track-h2">{t('soundwave.similar.title')}</h2>
        <CardsWait count={6} />
      </section>
    );
  }
  if (!shown) {
    return (
      <section>
        <h2 className="track-h2">{t('soundwave.similar.title')}</h2>
        <Nothing
          icon={<AudioLines size={40} />}
          title={t('soundwave.similar.empty')}
          desc={t('soundwave.similar.emptyDesc')}
        />
      </section>
    );
  }
  return (
    <section>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="track-h2 !mb-0">{t('soundwave.similar.title')}</h2>
        <Button
          title={t('soundwave.similar.playAll')}
          aria-label={t('soundwave.similar.playAll')}
          icon={<Play size={16} fill="currentColor" />}
          onClick={() => usePlayerStore.getState().play(shown.tracks[0], shown.tracks)}
        />
        {clusters.length > 1 && (
          <Segmented
            value={shown.id}
            onChange={setChosen}
            options={clusters.map(({ id }) => ({
              id,
              label: t(`soundwave.similar.cluster.${id}`),
              title: t(`soundwave.similar.cluster.${id}Desc`),
            }))}
          />
        )}
      </header>
      <ClusterFeedbackProvider value={feedback}>
        <HorizontalScroll key={shown.id}>
          {neighbors
            ? neighbors.map(({ neighbor, track }) => (
                <div key={neighbor.artist_id} className="w-[176px] shrink-0">
                  <NeighborCard neighbor={neighbor} track={track} queue={shown.tracks} />
                </div>
              ))
            : shown.tracks.map((track) => (
                <div key={track.urn} className="w-[176px] shrink-0">
                  <TrackCard track={track} queue={shown.tracks} />
                </div>
              ))}
        </HorizontalScroll>
      </ClusterFeedbackProvider>
    </section>
  );
});
