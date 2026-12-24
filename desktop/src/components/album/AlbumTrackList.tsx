import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { dur } from '../../lib/formatters';
import { Music } from '../../lib/icons';
import { getDisplayTitle } from '../../lib/track-display';
import type { Track } from '../../stores/player';
import { TrackTableRow } from '../music/TrackTableRow';
import { Nothing } from '../ui/Waiting';

/** A song the catalogue knows but nobody has uploaded: in its place, quiet and without a button. */
const WantedRow = memo(function WantedRow({ track, at }: { track: Track; at: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex h-12 items-center gap-4 px-4">
      <span className="w-8 text-center text-[14px] tabular-nums text-white/55">{at}</span>
      <p className="min-w-0 flex-1 truncate text-[15px] text-white/62">{getDisplayTitle(track)}</p>
      <span className="text-[13px] text-white/55">{t('album.notUploaded')}</span>
      <span className="w-14 text-right text-[13px] tabular-nums text-white/55">
        {track.duration ? dur(track.duration) : ''}
      </span>
    </div>
  );
});

export const AlbumTrackList = memo(function AlbumTrackList({ tracks }: { tracks: Track[] }) {
  const { t } = useTranslation();
  const playable = useMemo(
    () => tracks.filter((track) => track.enrichment?.availability !== 'wanted'),
    [tracks],
  );

  if (tracks.length === 0)
    return <Nothing icon={<Music size={40} />} title={t('album.noTracks')} />;

  return (
    <section>
      {playable.length < tracks.length && (
        <p className="mb-4 max-w-[560px] text-[14px] leading-relaxed text-white/75">
          {t('album.availability', { count: playable.length, total: tracks.length })}
        </p>
      )}
      {tracks.map((track, i) =>
        track.enrichment?.availability === 'wanted' ? (
          <WantedRow key={track.urn} track={track} at={i + 1} />
        ) : (
          <TrackTableRow key={track.urn} track={track} index={i} queue={playable} />
        ),
      )}
    </section>
  );
});
