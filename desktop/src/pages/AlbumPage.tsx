import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { AlbumCast } from '../components/album/AlbumCast';
import { AlbumHero } from '../components/album/AlbumHero';
import { AlbumTrackList } from '../components/album/AlbumTrackList';
import { useAlbumDetail } from '../components/album/useAlbumData';
import { AlbumCard } from '../components/artist/ArtistAlbumsTab';
import { useArtistAlbums } from '../components/artist/useArtistData';
import { HorizontalScroll } from '../components/ui/HorizontalScroll';
import { PageLight } from '../components/ui/PageLight';
import { PageFailed, PageWait } from '../components/ui/Waiting';
import { art } from '../lib/formatters';

export function AlbumPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const album = useAlbumDetail(id);
  const data = album.data;
  const artist = data?.primary_artist;
  const { data: albums = [] } = useArtistAlbums(artist?.id);
  const others = albums.filter((other) => other.id !== data?.id);

  if (!data) {
    return album.error ? <PageFailed onRetry={() => void album.refetch()} /> : <PageWait />;
  }

  return (
    <div className="relative min-h-screen w-full">
      <PageLight cover={art(data.cover_url, 't300x300')} />
      <div className="person-page flex flex-col gap-12">
        <AlbumHero album={data} />
        <AlbumTrackList tracks={data.tracks} />
        <AlbumCast artists={data.artists.filter((other) => other.id !== artist?.id)} />
        {others.length > 0 && (
          <section>
            <h2 className="mb-5 text-[24px] font-bold tracking-[-0.03em] text-white">
              {t('album.more')}
            </h2>
            <HorizontalScroll>
              {others.map((other) => (
                <div key={other.id} className="w-[176px] shrink-0">
                  <AlbumCard album={other} />
                </div>
              ))}
            </HorizontalScroll>
          </section>
        )}
      </div>
    </div>
  );
}
