import type React from 'react';
import { useTranslation } from 'react-i18next';
import { art } from '../../../lib/formatters';
import { AudioLines } from '../../../lib/icons';
import { openTrackMenu } from '../../../lib/useTrackContextMenu';
import type { Track } from '../../../stores/player';
import { IceIcon } from '../../ui/IceIcon';
import { Sleeve } from '../../ui/Sleeve';

/** How many covers stand on each side. */
const SIDE = 2;

/** Place of a cover that stands `offset` steps from the middle one. */
function placeOf(offset: number): React.CSSProperties {
  const side = Math.sign(offset);
  const far = Math.abs(offset);
  return {
    transform: far
      ? `translateX(${side * (34 + far * 38)}%) translateZ(${-90 - far * 110}px) rotateY(${side * -38}deg)`
      : 'none',
    filter: far ? `brightness(${far === 1 ? 0.62 : 0.34})` : 'none',
    opacity: far > SIDE ? 0 : 1,
    zIndex: 10 - far,
  };
}

/**
 * The queue as a row of records: the playing cover in the middle, the last ones on the left, the next
 * ones on the right. A new track turns the row by a step, a cover on the side jumps to its track.
 */
export function CoverDeck({
  tracks,
  index,
  playing,
  waiting,
  disabled,
  label,
  onMain,
  onPick,
  stageRef,
}: {
  tracks: Track[];
  index: number;
  playing: boolean;
  /** The sound is still on its way. */
  waiting: boolean;
  disabled?: boolean;
  label: string;
  onMain: () => void;
  onPick: (track: Track, index: number) => void;
  /** The box of the middle cover: the ribbon stands behind it. */
  stageRef: (el: HTMLElement | null) => void;
}) {
  const { t } = useTranslation();
  // One more than is seen on each side, so a cover fades in and out instead of appearing.
  const from = Math.max(0, index - SIDE - 1);
  const seen = new Set<string>();
  const row = tracks
    .slice(from, index + SIDE + 2)
    .map((track, i) => ({ track, at: from + i }))
    .filter(({ track, at }) => {
      // A track queued twice keeps the place nearest to the middle.
      if (at !== index && track.urn === tracks[index]?.urn) return false;
      return !seen.has(track.urn) && !!seen.add(track.urn);
    });

  return (
    <div
      ref={stageRef}
      className="relative size-[clamp(168px,calc(100vh-556px),420px)] shrink-0"
      style={{ perspective: '1300px', transformStyle: 'preserve-3d' }}
    >
      {row.length === 0 && (
        <div className="flex h-full w-full items-center justify-center rounded-[16px] bg-white/[0.05]">
          <AudioLines size={44} className="text-white opacity-55" />
        </div>
      )}
      {row.map(({ track, at }) => {
        const offset = at - index;
        const main = offset === 0;
        const cover = art(track.artwork_url, 't500x500');
        const name = `${track.user?.username ?? ''} — ${track.title}`;
        return (
          <button
            key={track.urn}
            type="button"
            title={main ? undefined : name}
            aria-label={main ? label : `${t('track.play')}: ${name}`}
            tabIndex={Math.abs(offset) > SIDE ? -1 : undefined}
            disabled={main && disabled}
            onClick={main ? onMain : () => onPick(track, at)}
            onContextMenu={(e) => openTrackMenu(e, track)}
            className={`deck-cover group/art absolute inset-0 cursor-pointer disabled:cursor-default ${main ? 'is-main' : ''}`}
            style={placeOf(offset)}
          >
            <span className="deck-face">
              {cover ? (
                <img src={cover} alt="" className="h-full w-full object-cover" decoding="async" />
              ) : (
                <Sleeve name={track.title} />
              )}
              {main && (
                <span className={`deck-play ${playing ? '' : 'is-shown'}`}>
                  {waiting ? (
                    <IceIcon name="loader" size={26} className="animate-spin" />
                  ) : (
                    <IceIcon name={playing ? 'pause' : 'play'} size={28} solid />
                  )}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
