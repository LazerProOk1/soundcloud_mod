import { useTrackCover } from '../../lib/track-cover';
import type { Track } from '../../stores/player';
import { Sleeve } from '../ui/Sleeve';

/** The cover of a track in a list. */
export function TrackCover({ track, size }: { track: Track; size: string }) {
  const cover = useTrackCover(track, size);
  return cover ? (
    <img
      src={cover}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  ) : (
    <Sleeve name={track.title} />
  );
}
