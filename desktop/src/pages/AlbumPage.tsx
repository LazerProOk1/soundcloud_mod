import { useParams } from 'react-router-dom';
import { AlbumCast } from '../components/album/AlbumCast';
import { AlbumHero } from '../components/album/AlbumHero';
import { AlbumTrackList } from '../components/album/AlbumTrackList';
import { useAlbumDetail } from '../components/album/useAlbumData';
import { StudioRouteState } from '../components/ui/StudioRouteState';
import { USER_PAGE_KEYFRAMES } from '../components/user/keyframes';

export function AlbumPage() {
  const { id } = useParams<{ id: string }>();

  const album = useAlbumDetail(id);
  const data = album.data;

  if (album.isLoading) return <StudioRouteState pending />;
  if (!data) return <StudioRouteState retry={() => void album.refetch()} />;

  return (
    <>
      <style>{USER_PAGE_KEYFRAMES}</style>
      <div className="relative w-full min-h-screen">
        <div
          className="studio-page studio-album relative z-10 w-full pb-20 flex flex-col"
          style={{ isolation: 'isolate' }}
        >
          <AlbumHero album={data} />
          <AlbumTrackList tracks={data.tracks} />
          <AlbumCast artists={data.artists} />
        </div>
      </div>
    </>
  );
}
