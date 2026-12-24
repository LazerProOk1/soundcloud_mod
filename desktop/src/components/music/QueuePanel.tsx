import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import { art, dur, durLong } from '../../lib/formatters';
import { useInfiniteScroll } from '../../lib/hooks';
import { GripVertical, ListMusic, ListPlus, Trash2, X } from '../../lib/icons';
import { clearWithUndo } from '../../lib/queue-actions';
import { getArtistDisplay, useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { openTrackMenu } from '../../lib/useTrackContextMenu';
import { usePlayerStore } from '../../stores/player';
import { NewPlaylist } from '../playlist/NewPlaylist';
import { NowLight, PlayingMark } from '../ui/PlayingMark';
import { Sleeve } from '../ui/Sleeve';
import { useLeaving } from '../ui/useLeaving';
import { Nothing } from '../ui/Waiting';
import { CacheBadge } from './CacheBadge';
import { UploadKindDot } from './UploadKindDot';

/* ── Now Playing (single, non-draggable) ─────────────────────────── */
const NowPlayingItem = React.memo(() => {
  const { currentTrack, isPlaying } = usePlayerStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
    })),
  );

  if (!currentTrack) return null;
  const artwork = art(currentTrack.artwork_url, 't200x200');

  const handleClick = () => {
    const { pause, resume } = usePlayerStore.getState();
    isPlaying ? pause() : resume();
  };

  return (
    <div
      className="now-row flex items-center gap-3.5 px-2 py-2 rounded-[14px] cursor-pointer"
      onClick={handleClick}
    >
      <NowLight cover={artwork} />
      <div className="w-14 h-14 rounded-md overflow-hidden shrink-0 relative bg-white/[0.04]">
        {artwork ? (
          <img src={artwork} alt="" className="w-full h-full object-cover" decoding="async" />
        ) : (
          <Sleeve name={currentTrack.title} />
        )}
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
          <PlayingMark playing={isPlaying} />
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-bold text-white truncate leading-snug">
          {currentTrack.title}
        </p>
        <p className="text-[13px] text-white/55 truncate mt-0.5">
          {getArtistDisplay(currentTrack).primary}
        </p>
      </div>
      <span className="text-[12px] text-white/55 tabular-nums shrink-0">
        {dur(currentTrack.duration)}
      </span>
    </div>
  );
});

/* ── Draggable queue list ────────────────────────────────────────── */
const QueueRow = React.memo(function QueueRow({
  track,
  absIdx,
}: {
  track: ReturnType<typeof usePlayerStore.getState>['queue'][number];
  absIdx: number;
}) {
  const { t } = useTranslation();
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isCurrent = absIdx === queueIndex;
  const artwork = art(track.artwork_url, 't200x200');

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(absIdx),
  });

  const handleClick = () => {
    const { playFromQueue, pause, resume } = usePlayerStore.getState();
    if (absIdx === queueIndex && isPlaying) pause();
    else if (absIdx === queueIndex) resume();
    else playFromQueue(absIdx);
  };

  const handleRemove = () => {
    usePlayerStore.getState().removeFromQueue(absIdx);
  };

  return (
    <div
      onContextMenu={(e) => openTrackMenu(e, track, absIdx)}
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`ui-icon flex items-center gap-3 pl-1 pr-2 py-1.5 rounded-lg group select-none ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <div
        className="text-transparent group-hover:text-white/35 hover:!text-white/70 cursor-grab active:cursor-grabbing transition-colors touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={14} />
      </div>

      <div
        className="w-11 h-11 rounded-md overflow-hidden shrink-0 relative bg-white/[0.04] cursor-pointer"
        onClick={handleClick}
      >
        {artwork ? (
          <img src={artwork} alt="" className="w-full h-full object-cover" decoding="async" />
        ) : (
          <Sleeve name={track.title} />
        )}
        {isCurrent && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <PlayingMark playing={isPlaying} />
          </div>
        )}
      </div>

      <QueueTrackRowBody track={track} isCurrent={isCurrent} onClick={handleClick} />

      <span className="text-[12px] text-white/55 tabular-nums shrink-0 group-hover:hidden">
        {dur(track.duration)}
      </span>

      <button
        type="button"
        title={t('player.removeFromQueue')}
        aria-label={t('player.removeFromQueue')}
        onClick={(e) => {
          e.stopPropagation();
          handleRemove();
        }}
        className="ui-icon hidden group-hover:flex w-8 h-8 rounded-full items-center justify-center text-white/55 hover:text-white cursor-pointer shrink-0"
      >
        <X size={15} />
      </button>
    </div>
  );
});

const QueueTrackRowBody = React.memo(function QueueTrackRowBody({
  track,
  isCurrent,
  onClick,
}: {
  track: import('../../stores/player').Track;
  isCurrent: boolean;
  onClick: () => void;
}) {
  const artistDisplay = useArtistDisplay(track);
  const displayTitle = useDisplayTitle(track);
  return (
    <div className="flex-1 min-w-0 cursor-pointer" onClick={onClick}>
      <p className={`text-[14px] text-white truncate leading-snug ${isCurrent ? 'font-bold' : ''}`}>
        {displayTitle}
      </p>
      <p className="text-[12.5px] text-white/55 truncate mt-0.5 flex items-center gap-1">
        <UploadKindDot kind={artistDisplay.uploadKind} />
        <span className="truncate">{artistDisplay.primary}</span>
        <CacheBadge urn={track.urn} size={13} />
      </p>
    </div>
  );
});

const DraggableQueue = React.memo(({ startIndex }: { startIndex: number }) => {
  const queue = usePlayerStore((s) => s.queue);
  // Every row is a drag target: a queue of all the likes at once would freeze the window.
  const [rows, setRows] = useState(60);
  const items = queue.slice(startIndex, startIndex + rows);
  const more = startIndex + rows < queue.length;
  const end = useInfiniteScroll(more, false, () => setRows((n) => n + 60));
  const itemIds = items.map((_, localIdx) => String(startIndex + localIdx));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        usePlayerStore.getState().moveInQueue(Number(active.id), Number(over.id));
      }}
    >
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-0.5">
          {items.map((track, localIdx) => (
            <QueueRow
              key={`${track.urn}-${startIndex + localIdx}`}
              track={track}
              absIdx={startIndex + localIdx}
            />
          ))}
          <div ref={end} className="h-px" />
        </div>
      </SortableContext>
    </DndContext>
  );
});

const HEAD_BTN =
  'ui-icon w-9 h-9 rounded-full flex items-center justify-center text-white/60 hover:text-white cursor-pointer';

/* ── Panel ───────────────────────────────────────────────────────── */
export const QueuePanel = React.memo(
  ({ open, onClose }: { open: boolean; onClose: () => void }) => {
    const { t } = useTranslation();
    const { currentTrack, queue, queueIndex } = usePlayerStore(
      useShallow((s) => ({
        currentTrack: s.currentTrack,
        queue: s.queue,
        queueIndex: s.queueIndex,
      })),
    );

    const leaving = useLeaving<HTMLDivElement>(open);
    if (!leaving.there) return null;

    const upcoming = queue.slice(queueIndex + 1);
    const upNextCount = upcoming.length;
    const upNextDurationMs = upcoming.reduce((acc, tr) => acc + (tr.duration || 0), 0);

    return (
      <>
        {/* Backdrop */}
        <div
          className="sheet-veil z-[55]!"
          data-state={leaving.props['data-state']}
          onClick={onClose}
        />

        {/* Panel */}
        <div
          {...leaving.props}
          role="dialog"
          aria-label={t('player.queue')}
          className="drawer app-surface fixed top-3 right-3 bottom-3 w-[min(380px,calc(100vw-24px))] z-[60] flex flex-col overflow-hidden rounded-[26px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-6 pb-4">
            <h2 className="text-[26px] font-bold tracking-[-0.03em] text-white">
              {t('player.queue')}
            </h2>
            <div className="flex items-center gap-1">
              {queue.length > 0 && (
                <NewPlaylist trackUrns={queue.map((track) => track.urn)}>
                  <button
                    type="button"
                    title={t('player.saveQueue')}
                    aria-label={t('player.saveQueue')}
                    className={HEAD_BTN}
                  >
                    <ListPlus size={17} />
                  </button>
                </NewPlaylist>
              )}
              {queue.length > 0 && (
                <button
                  type="button"
                  title={t('player.clearQueue')}
                  aria-label={t('player.clearQueue')}
                  onClick={() => clearWithUndo('all')}
                  className={HEAD_BTN}
                >
                  <Trash2 size={16} />
                </button>
              )}
              <button
                type="button"
                aria-label={t('common.close', 'Close')}
                onClick={onClose}
                className={HEAD_BTN}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Now Playing (single item, not draggable) */}
          {currentTrack && (
            <div className="px-4 pb-2">
              <p className="text-[14px] text-white font-bold mb-1.5 px-2">
                {t('player.nowPlaying')}
              </p>
              <NowPlayingItem />
            </div>
          )}

          {/* Up Next (draggable) */}
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {upNextCount > 0 && (
              <>
                <div className="flex items-center justify-between mb-1.5 mt-4 px-2">
                  <p className="text-[14px] text-white font-bold">
                    {t('player.upNext')}
                    <span className="ml-2 text-[12.5px] font-normal text-white/62 tabular-nums">
                      {upNextCount}
                      {upNextDurationMs > 0 ? ` · ${durLong(upNextDurationMs)}` : ''}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => clearWithUndo('upcoming')}
                    className="text-[12.5px] font-semibold text-white/55 hover:text-white transition-colors cursor-pointer"
                  >
                    {t('player.clearUpcoming')}
                  </button>
                </div>
                <DraggableQueue startIndex={queueIndex + 1} />
              </>
            )}

            {queue.length === 0 && (
              <Nothing
                icon={<ListMusic size={40} />}
                title={t('player.queueEmpty')}
                desc={t('player.queueEmptyDesc')}
              />
            )}
          </div>
        </div>
      </>
    );
  },
);
