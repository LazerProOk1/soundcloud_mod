import { trackArtist } from '../../../lib/track-actions';
import { getDisplayTitle } from '../../../lib/track-display';
import type { Track } from '../../../stores/player';
import { TrackCover } from '../TrackCover';

export function TrackMenuHeader({ track }: { track: Track }) {
  return (
    <div className="flex items-center gap-3 px-2.5 pt-1.5 pb-2.5">
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/[0.04] ring-1 ring-white/[0.08] shadow-md">
        <TrackCover track={track} size="t200x200" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-snug text-white/90">
          {getDisplayTitle(track)}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-white/55">{trackArtist(track)}</p>
      </div>
    </div>
  );
}
