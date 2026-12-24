import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ArtistAboutTab } from '../components/artist/ArtistAboutTab';
import { ArtistAlbumsTab } from '../components/artist/ArtistAlbumsTab';
import { ArtistHero } from '../components/artist/ArtistHero';
import { ArtistRelatedTab } from '../components/artist/ArtistRelatedTab';
import { ArtistTracksTab, type TracksView } from '../components/artist/ArtistTracksTab';
import type { ArtistTabId, TracksSort } from '../components/artist/types';
import { useArtistDetail } from '../components/artist/useArtistData';
import { ArtistSoundWave } from '../components/artist/wave/ArtistSoundWave';
import { PageLight } from '../components/ui/PageLight';
import { PageFailed, PageWait } from '../components/ui/Waiting';
import { type TabDescriptor, TabDock } from '../components/user/TabDock';
import { art } from '../lib/formatters';

export function ArtistPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const detail = useArtistDetail(id);
  const artist = detail.data;

  const [tab, setTab] = useState<ArtistTabId>('tracks');
  const [primarySort, setPrimarySort] = useState<TracksSort>('popular');
  const [featuredSort, setFeaturedSort] = useState<TracksSort>('popular');
  const [primaryView, setPrimaryView] = useState<TracksView>('list');
  const [featuredView, setFeaturedView] = useState<TracksView>('list');

  const tabs = useMemo<ReadonlyArray<TabDescriptor<ArtistTabId>>>(() => {
    if (!artist) return [];
    const out: TabDescriptor<ArtistTabId>[] = [
      { id: 'tracks', label: t('artist.tracks'), count: artist.track_count_primary },
    ];
    if (artist.track_count_featured > 0) {
      out.push({
        id: 'appears',
        label: t('artist.appearsOn'),
        count: artist.track_count_featured,
      });
    }
    // A tab with nothing behind it is not there.
    if (artist.album_count > 0) {
      out.push({ id: 'albums', label: t('artist.albums'), count: artist.album_count });
    }
    if (artist.related_artists.length > 0) {
      out.push({
        id: 'related',
        label: t('artist.related'),
        count: artist.related_artists.length,
      });
    }
    out.push({ id: 'about', label: t('artist.about') });
    return out;
  }, [artist, t]);

  if (!artist) {
    return detail.error ? <PageFailed onRetry={() => void detail.refetch()} /> : <PageWait round />;
  }

  return (
    <div className="relative w-full min-h-screen">
      <PageLight cover={art(artist.avatar_url, 't300x300')} />
      <div className="person-page">
        <ArtistHero artist={artist} />

        <div className="mt-10">
          <ArtistSoundWave key={artist.id} artistId={artist.id} artistName={artist.name} />
        </div>

        <div className="mt-10 mb-8">
          <TabDock<ArtistTabId> tabs={tabs} active={tab} onChange={setTab} />
        </div>

        <div>
          {tab === 'tracks' && (
            <ArtistTracksTab
              artistId={artist.id}
              role="primary"
              sort={primarySort}
              onSortChange={setPrimarySort}
              view={primaryView}
              onViewChange={setPrimaryView}
            />
          )}
          {tab === 'appears' && (
            <ArtistTracksTab
              artistId={artist.id}
              role="featured"
              sort={featuredSort}
              onSortChange={setFeaturedSort}
              view={featuredView}
              onViewChange={setFeaturedView}
            />
          )}
          {tab === 'albums' && <ArtistAlbumsTab artistId={artist.id} />}
          {tab === 'related' && <ArtistRelatedTab related={artist.related_artists} />}
          {tab === 'about' && <ArtistAboutTab artist={artist} />}
        </div>
      </div>
    </div>
  );
}
