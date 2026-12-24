import type React from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { art } from '../../../lib/formatters';
import { ChevronDown } from '../../../lib/icons';
import { ClusterFeedbackProvider } from '../../../lib/recsFeedback';
import { getArtistDisplay, getDisplayTitle } from '../../../lib/track-display';
import { openTrackMenu } from '../../../lib/useTrackContextMenu';
import { type Track, usePlayerStore } from '../../../stores/player';
import { useSettingsStore } from '../../../stores/settings';
import { type ClusterId, useClusterWave } from '../../music/cluster';
import { useInfiniteWave } from '../../music/soundwave/use-infinite-wave';
import { Button } from '../../ui/Button';
import { HorizontalScroll } from '../../ui/HorizontalScroll';
import { IceIcon } from '../../ui/IceIcon';
import { Segmented } from '../../ui/Segmented';
import { Skeleton } from '../../ui/Skeleton';
import { Sleeve } from '../../ui/Sleeve';
import { useArtistTracks } from '../useArtistData';
import './artist-wave.css';

const PARTS: ClusterId[] = ['essence', 'vibe', 'neighbors', 'deep'];
/** Of the artist's own songs, while the server is still gathering the wave. */
const FIRST = 12;
const BLANKS = 9;

/** What each artist's wave has put into the queue; it goes on after the page is left. */
const queued = new Map<string, Set<string>>();
const queuedBy = (artistId: string) => {
  let urns = queued.get(artistId);
  if (!urns) {
    urns = new Set();
    queued.set(artistId, urns);
  }
  return urns;
};

/** One wave of the row is seven covers long. */
const phase = (i: number) => Math.sin((i * 2 * Math.PI) / 7);

/** The piece of the line that runs through one cover, from its left neighbour to its right one. */
function piece(i: number): string {
  const y = (at: number) => 60 + phase(at) * 30 - phase(i) * 30;
  const points = [-0.5, -0.25, 0, 0.25, 0.5];
  return points.map((d) => `${(d + 0.5) * 100},${y(i + d).toFixed(2)}`).join(' L');
}

/** A place on the wave: `--rise` puts it on the crest or in the trough. */
function Place({ at, children }: { at: number; children: React.ReactNode }) {
  return (
    <div
      className="wave-place"
      style={{ '--rise': phase(at), '--turn': at } as React.CSSProperties}
    >
      <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M${piece(at)}`} vectorEffect="non-scaling-stroke" />
      </svg>
      {children}
    </div>
  );
}

/**
 * The wave around an artist, drawn as one: covers ride on a line, crest after trough. The artist's
 * own songs are there at once, the finds of the server join when they come.
 */
export const ArtistSoundWave = memo(function ArtistSoundWave({
  artistId,
  artistName,
}: {
  artistId: string;
  artistName: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const collapsed = useSettingsStore((s) => s.artistWaveCollapsed);
  const setCollapsed = useSettingsStore((s) => s.setArtistWaveCollapsed);
  const [part, setPart] = useState<ClusterId>('wave');

  const { data, isLoading } = useClusterWave({
    queryKey: ['cluster-wave', 'artist', artistId],
    url: artistId ? `/recommendations/artist/${encodeURIComponent(artistId)}` : null,
    keepAs: `artist:${artistId}`,
  });
  const own = useArtistTracks(artistId, 'primary', 'popular');
  const found = data?.allTracks;

  const whole = useMemo(
    () =>
      found?.length
        ? found
        : (own.data ?? [])
            .filter((track) => track.enrichment?.availability !== 'wanted')
            .slice(0, FIRST),
    [found, own.data],
  );
  const parts = PARTS.flatMap((id) => data?.clusters.find((cluster) => cluster.id === id) ?? []);
  const shown = parts.find((cluster) => cluster.id === part)?.tracks ?? whole;
  const neighbors = data?.clusters.find((cluster) => cluster.id === 'neighbors')?.neighbors;
  const gathering = isLoading || (own.isLoading && whole.length === 0);

  const urn = usePlayerStore((s) => s.currentTrack?.urn);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const mine = queuedBy(artistId);
  // The set above is no state: a wave started from the track that already plays has to redraw.
  const [, redraw] = useState(0);
  const live = !!urn && mine.has(urn);
  const playing = live && isPlaying;

  const remember = useCallback(
    (tracks: Track[]) => {
      for (const track of tracks) queuedBy(artistId).add(track.urn);
    },
    [artistId],
  );
  useInfiniteWave({
    enabled: !!artistId,
    seedKind: 'artist',
    seedId: artistId,
    initialTracks: NONE,
    initialCursor: null,
    ownsTrack: useCallback((track: string) => queuedBy(artistId).has(track), [artistId]),
    onTracksAdded: remember,
  });

  const start = (track: Track) => {
    const { play, pause, resume } = usePlayerStore.getState();
    if (urn === track.urn && live) {
      if (isPlaying) pause();
      else resume();
      return;
    }
    mine.clear();
    remember(shown);
    redraw((n) => n + 1);
    play(track, shown);
  };
  const toggle = () => {
    if (live) {
      const { pause, resume } = usePlayerStore.getState();
      if (isPlaying) pause();
      else resume();
    } else if (shown[0]) start(shown[0]);
  };

  // Nothing of the artist can play and the server knows nothing near: no empty block on the page.
  if (!gathering && whole.length === 0) return null;

  return (
    <section className="artist-wave" data-playing={playing || undefined}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-[220px] flex-1">
          <h2 className="text-[26px] font-bold tracking-[-0.035em] text-white">
            {t('artist.wave.title')}
          </h2>
          <p className="mt-0.5 text-[14px] text-white/70">
            {part === 'wave' || !parts.length
              ? t('artist.wave.desc', { name: artistName })
              : t(`artist.wave.cluster.${part}Desc`)}
          </p>
        </div>
        <Button
          className="px-5"
          disabled={shown.length === 0}
          icon={<IceIcon name={playing ? 'pause' : 'play'} size={17} solid />}
          onClick={toggle}
        >
          {t(playing ? 'artist.wave.pause' : 'artist.wave.playAll')}
        </Button>
        <Button
          kind="quiet"
          title={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          aria-expanded={!collapsed}
          icon={
            <ChevronDown
              size={18}
              className={`transition-transform duration-500 ${collapsed ? '' : 'rotate-180'}`}
            />
          }
          onClick={() => setCollapsed(!collapsed)}
        />
      </div>

      {!collapsed && (
        <>
          {parts.length > 1 && (
            <div className="mt-4 max-w-full overflow-x-auto scrollbar-hide">
              <Segmented<ClusterId>
                value={part}
                onChange={setPart}
                options={(['wave', ...parts.map((cluster) => cluster.id)] as ClusterId[]).map(
                  (id) => ({ id, label: t(`artist.wave.cluster.${id}`) }),
                )}
              />
            </div>
          )}
          <ClusterFeedbackProvider value={{ clusterId: part }}>
            <HorizontalScroll key={part} className="wave-row">
              {shown.map((track, i) => {
                const title = getDisplayTitle(track);
                const artist = getArtistDisplay(track).primary;
                const cover = art(track.artwork_url, 't300x300');
                const near = neighbors?.find((n) => track.urn.endsWith(`:${n.track_id}`));
                const on = urn === track.urn;
                return (
                  <Place key={track.urn} at={i}>
                    <button
                      type="button"
                      className="wave-cover"
                      data-on={on || undefined}
                      aria-label={`${t('track.play')}: ${artist} — ${title}`}
                      onClick={() => start(track)}
                      onContextMenu={(e) => openTrackMenu(e, track)}
                    >
                      {cover ? (
                        <img src={cover} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <Sleeve name={title} />
                      )}
                      <span className="wave-play">
                        <IceIcon name={on && isPlaying ? 'pause' : 'play'} size={22} solid />
                      </span>
                    </button>
                    <p className="wave-title">{title}</p>
                    {near ? (
                      <button
                        type="button"
                        className="wave-by cursor-pointer hover:text-white hover:underline"
                        onClick={() => navigate(`/artist/${encodeURIComponent(near.artist_id)}`)}
                      >
                        {near.artist_name}
                      </button>
                    ) : (
                      <p className="wave-by">{artist}</p>
                    )}
                  </Place>
                );
              })}
              {gathering &&
                Array.from({ length: Math.max(3, BLANKS - shown.length) }, (_, i) => (
                  <Place key={`blank-${shown.length + i}`} at={shown.length + i}>
                    <Skeleton className="wave-cover" />
                    <Skeleton className="mt-3 h-3.5 w-20" />
                    <Skeleton className="mt-2 h-3 w-14" />
                  </Place>
                ))}
            </HorizontalScroll>
          </ClusterFeedbackProvider>
        </>
      )}
    </section>
  );
});

const NONE: Track[] = [];
