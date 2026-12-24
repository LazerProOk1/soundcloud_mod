import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { art, dur } from '../../lib/formatters';
import { Shuffle } from '../../lib/icons';
import { useIsPlayingFrom } from '../../lib/useTrackPlay';
import { usePlayerStore } from '../../stores/player';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';
import type { AlbumDetail } from './types';
import './album-hero.css';

/** The sleeve with its record: the record comes out when the album plays, and turns. */
export const AlbumHero = memo(function AlbumHero({ album }: { album: AlbumDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const kind = (album.type ?? 'album').toLowerCase();
  const cover = art(album.cover_url, 't500x500');
  const tracks = useMemo(
    () => album.tracks.filter((track) => track.enrichment?.availability !== 'wanted'),
    [album.tracks],
  );
  const urns = useMemo(() => new Set(tracks.map((track) => track.urn)), [tracks]);
  const playing = useIsPlayingFrom(urns);
  const length = tracks.reduce((sum, track) => sum + (track.duration ?? 0), 0);

  const listen = useCallback(() => {
    const { play, pause, resume, currentTrack } = usePlayerStore.getState();
    if (playing) pause();
    else if (currentTrack && urns.has(currentTrack.urn)) resume();
    else play(tracks[0], tracks);
  }, [playing, tracks, urns]);
  const shuffled = () => {
    const mixed = tracks
      .map((track) => ({ track, at: Math.random() }))
      .sort((a, b) => a.at - b.at)
      .map(({ track }) => track);
    usePlayerStore.getState().play(mixed[0], mixed);
  };

  const artist = album.primary_artist;
  return (
    <header className="album">
      <div className="album-sleeve" data-playing={playing || undefined}>
        <span className="album-disc" aria-hidden="true">
          {cover && <img src={cover} alt="" />}
        </span>
        <span data-cover-target className="album-cover">
          {cover ? <img src={cover} alt={album.title} /> : <Sleeve name={album.title} />}
        </span>
      </div>
      <div className="min-w-0 flex-1 basis-[300px]">
        <h1>{album.title}</h1>
        {artist && (
          <button
            type="button"
            onClick={() => navigate(`/artist/${encodeURIComponent(artist.id)}`)}
            className="mt-4 inline-flex max-w-full cursor-pointer items-center gap-2.5 text-[17px] font-semibold text-white hover:underline"
          >
            <Avatar src={artist.avatar_url} alt="" name={artist.name} size={30} />
            <span className="truncate">{artist.name}</span>
          </button>
        )}
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-white/75">
          <span>{t(`artist.kind.${kind}`, { defaultValue: kind })}</span>
          {album.release_year && <span className="tabular-nums">{album.release_year}</span>}
          <span>{t('album.tracksCount', { count: album.tracks.length })}</span>
          {length > 0 && <span className="tabular-nums">{dur(length)}</span>}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button
            kind="main"
            className="px-6"
            disabled={tracks.length === 0}
            icon={<IceIcon name={playing ? 'pause' : 'play'} size={18} solid />}
            onClick={listen}
          >
            {t(playing ? 'album.pauseAlbum' : 'album.playAlbum')}
          </Button>
          {tracks.length > 2 && (
            <Button className="px-4" icon={<Shuffle size={18} />} onClick={shuffled}>
              {t('kb.shuffle')}
            </Button>
          )}
        </div>
      </div>
    </header>
  );
});
