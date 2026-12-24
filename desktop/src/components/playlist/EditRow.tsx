import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { art, dur } from '../../lib/formatters';
import { Check, GripVertical, X } from '../../lib/icons';
import type { Place } from '../../lib/playlist-list';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { IceIcon } from '../ui/IceIcon';
import { Sleeve } from '../ui/Sleeve';

/** One song of the list being edited: a click picks it, a drag moves it with all that are picked. */
export const EditRow = React.memo(function EditRow({
  place,
  index,
  picked,
  /** How many songs move with this one. */
  together,
  copy,
  queue,
  onPick,
  onRemove,
}: {
  place: Place;
  index: number;
  picked: boolean;
  together: number;
  copy: boolean;
  queue: Track[];
  onPick: (index: number, range: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { track } = place;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: place.id });
  const { isThisPlaying, togglePlay } = useTrackPlay(track, queue);
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track).primary;
  const cover = art(track.artwork_url, 't67x67');
  const blocked = track.access === 'blocked';

  return (
    <div
      ref={setNodeRef}
      className="pl-row"
      data-picked={picked || undefined}
      data-dragging={isDragging || undefined}
      data-together={isDragging && together > 1 ? together : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...listeners}
      onClick={(e) => onPick(index, e.shiftKey)}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={picked}
        aria-label={t('playlist.pick', { title })}
        className="pl-check"
      >
        <span className="pl-number">{index + 1}</span>
        <span className="pl-tick">{picked && <Check size={13} />}</span>
      </button>
      <button
        type="button"
        className="pl-thumb"
        disabled={blocked}
        aria-label={t(isThisPlaying ? 'track.pause' : 'track.play')}
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
      >
        {cover ? <img src={cover} alt="" loading="lazy" /> : <Sleeve name={track.title} />}
        {!blocked && (
          <span className="pl-thumb-play">
            <IceIcon name={isThisPlaying ? 'pause' : 'play'} size={18} solid />
          </span>
        )}
      </button>
      <div className={`min-w-0 ${blocked ? 'opacity-50' : ''}`}>
        <p className="truncate text-[14.5px] font-medium text-white">{title}</p>
        <p className="truncate text-[13px] text-white/60">
          {blocked ? t('playlist.blocked') : artist}
        </p>
      </div>
      {copy ? <span className="pl-copy">{t('playlist.copy')}</span> : <span />}
      <span className="text-right text-[13px] tabular-nums text-white/55">
        {dur(track.duration)}
      </span>
      <button
        type="button"
        className="pl-icon"
        aria-label={t('playlist.removeTrack')}
        title={t('playlist.removeTrack')}
        onClick={(e) => {
          e.stopPropagation();
          onRemove(place.id);
        }}
      >
        <X size={16} />
      </button>
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="pl-icon pl-grip"
        {...attributes}
        aria-label={t('playlist.move', { title })}
        onClick={(e) => e.stopPropagation()}
      >
        <GripVertical size={16} />
      </button>
    </div>
  );
});
