import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { type Playlist, useSavePlaylist, useWholePlaylist } from '../../lib/hooks';
import { Music, WifiOff } from '../../lib/icons';
import { PLAYLIST_LIMIT } from '../../lib/playlist-append';
import {
  changesOf,
  copiesIn,
  movePlaces,
  type PlaylistDraft,
  placesOf,
  withTrack,
} from '../../lib/playlist-list';
import { saveFailure } from '../../lib/playlist-save';
import { getArtistDisplay } from '../../lib/track-display';
import type { Track } from '../../stores/player';
import { usePlaylistDraftStore } from '../../stores/playlist-draft';
import { Button } from '../ui/Button';
import { BusyNote, Nothing, RowsWait } from '../ui/Waiting';
import { AddTracks } from './AddTracks';
import { EditBar } from './EditBar';
import { EditHeader } from './EditHeader';
import { EditRow } from './EditRow';
import { OrderMenu } from './OrderMenu';
import './playlist.css';

const artistOf = (track: Track) => getArtistDisplay(track).primary;
const NOTHING: ReadonlySet<string> = new Set();
const NO_PLACES: PlaylistDraft['places'] = [];

/**
 * An own playlist being edited. Nothing leaves the page until "save": the draft can be stepped back,
 * thrown away, or left for later, and then goes to SoundCloud in one write.
 */
export function PlaylistEditor({
  playlist,
  onDelete,
}: {
  playlist: Playlist;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { urn } = playlist;
  const { from, now, songs, past } = usePlaylistDraftStore((s) => s.open[urn]);
  const { start, change, undo, close } = usePlaylistDraftStore(
    useShallow((s) => ({ start: s.start, change: s.change, undo: s.undo, close: s.close })),
  );
  const whole = useWholePlaylist(urn);
  const save = useSavePlaylist(urn);
  const ready =
    whole.isSuccess && !whole.late && !whole.hasNextPage && whole.fetchStatus === 'idle';

  const asLoaded = useMemo<PlaylistDraft>(
    () => ({
      title: playlist.title,
      description: playlist.description ?? '',
      sharing: playlist.sharing === 'private' ? 'private' : 'public',
      cover: null,
      places: placesOf(whole.items),
    }),
    [playlist, whole.items],
  );
  useEffect(() => {
    if (!from || (ready && !songs)) start(urn, asLoaded, ready);
  }, [ready, from, songs, start, urn, asLoaded]);

  const draft = now ?? asLoaded;
  // A part of the list must not be picked from, moved or saved as if it were all of it.
  const places = songs ? draft.places : NO_PLACES;
  const set = useCallback(
    (patch: Partial<PlaylistDraft>, by?: string) => change(urn, patch, by),
    [change, urn],
  );
  const changes = useMemo(() => (from && now ? changesOf(from, now) : null), [from, now]);
  const copies = useMemo(() => copiesIn(places, artistOf), [places]);
  const queue = useMemo(() => places.map((p) => p.track), [places]);

  /* ── Picking ── */
  const [chosen, setPicked] = useState(NOTHING);
  // A song that is gone from the list is not picked any more.
  const picked = useMemo(
    () => new Set(places.filter((p) => chosen.has(p.id)).map((p) => p.id)),
    [places, chosen],
  );
  const placesRef = useRef(places);
  placesRef.current = places;
  const lastPick = useRef(0);
  const pick = useCallback((index: number, range: boolean) => {
    const from = lastPick.current;
    lastPick.current = index;
    setPicked((old) => {
      const next = new Set(old);
      if (range) {
        const [a, b] = [Math.min(from, index), Math.max(from, index)];
        for (const p of placesRef.current.slice(a, b + 1)) next.add(p.id);
      } else {
        const { id } = placesRef.current[index];
        if (!next.delete(id)) next.add(id);
      }
      return next;
    });
  }, []);

  /* ── Changing ── */
  const setPlaces = useCallback((next: typeof places) => set({ places: next }), [set]);
  const remove = useCallback(
    (ids: ReadonlySet<string>) => setPlaces(placesRef.current.filter((p) => !ids.has(p.id))),
    [setPlaces],
  );
  const removeOne = useCallback((id: string) => remove(new Set([id])), [remove]);
  const add = useCallback(
    (track: Track) => {
      if (placesRef.current.length >= PLAYLIST_LIMIT) {
        toast.error(t('playlist.full', { count: PLAYLIST_LIMIT }));
        return;
      }
      setPlaces(withTrack(placesRef.current, track));
    },
    [setPlaces, t],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const id = String(active.id);
    const moving = picked.has(id) ? picked : new Set([id]);
    if (moving.has(String(over.id))) return;
    setPlaces(
      movePlaces(
        places,
        moving,
        places.findIndex((p) => p.id === over.id),
      ),
    );
  };

  /* ── Leaving ── */
  const saveAll = () => {
    if (!from || !now || save.isPending) return;
    if (!changes) {
      close(urn);
      return;
    }
    if (!now.title.trim()) {
      toast.error(t('playlist.needsName'));
      return;
    }
    save.mutate(
      { from, to: { ...now, title: now.title.trim() } },
      {
        onSuccess: () => {
          toast.success(t('playlist.saved'));
          close(urn);
        },
        onError: (error) => toast.error(saveFailure(error)),
      },
    );
  };

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    const typing = (e.target as HTMLElement).closest('input, textarea');
    const command = e.metaKey || e.ctrlKey;
    if (document.querySelector('[role="dialog"]')) return;
    if (command && e.code === 'KeyS') saveAll();
    else if (typing) return;
    else if (command && e.code === 'KeyZ' && !e.shiftKey) undo(urn);
    else if (command && e.code === 'KeyA') setPicked(new Set(places.map((p) => p.id)));
    else if (picked.size && (e.key === 'Delete' || e.key === 'Backspace')) remove(picked);
    else if (picked.size && e.key === 'Escape') setPicked(NOTHING);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);

  return (
    <div className="pl-edit" data-saving={save.isPending || undefined}>
      <EditHeader playlist={playlist} draft={draft} change={set} />

      <div className="pl-bench">
        <section className="min-w-0">
          <div className="pl-tools">
            <h2 className="mr-auto text-[17px] font-semibold tracking-[-0.02em] text-white">
              {songs || playlist.track_count > 0
                ? t('import.tracksCount', { count: songs ? places.length : playlist.track_count })
                : t('search.tracks')}
            </h2>
            {copies.size > 0 && (
              <Button kind="quiet" className="px-3" onClick={() => remove(copies)}>
                {t('playlist.dropCopies', { count: copies.size })}
              </Button>
            )}
            {places.length > 1 && (
              <OrderMenu places={places} artistOf={artistOf} onChange={setPlaces} />
            )}
          </div>

          {!songs ? (
            whole.isError ? (
              <Nothing
                icon={<WifiOff size={40} />}
                title={t('trackList.loadFailed')}
                desc={t('common.errorDesc')}
              >
                <Button kind="main" className="px-5" onClick={() => void whole.refetch()}>
                  {t('common.retry')}
                </Button>
              </Nothing>
            ) : (
              <>
                {whole.late && <BusyNote late={whole.late} />}
                <RowsWait count={8} />
              </>
            )
          ) : places.length === 0 ? (
            <Nothing
              icon={<Music size={40} />}
              title={t('playlist.emptyEdit')}
              desc={t('playlist.emptyEditHint')}
            />
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}>
              <SortableContext
                items={places.map((p) => p.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="pl-rows" data-picking={picked.size > 0 || undefined}>
                  {places.map((place, i) => (
                    <EditRow
                      key={place.id}
                      place={place}
                      index={i}
                      picked={picked.has(place.id)}
                      together={picked.has(place.id) ? picked.size : 1}
                      copy={copies.has(place.id)}
                      queue={queue}
                      onPick={pick}
                      onRemove={removeOne}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </section>
        {songs && <AddTracks places={places} onAdd={add} />}
      </div>

      <EditBar
        changes={changes}
        saving={save.isPending}
        ready={!!now}
        canUndo={past.length > 0}
        picked={places.filter((p) => picked.has(p.id)).map((p) => p.track.urn)}
        onUndo={() => undo(urn)}
        onLeave={() => close(urn)}
        onSave={saveAll}
        onDelete={onDelete}
        onUnpick={() => setPicked(NOTHING)}
        onRemovePicked={() => remove(picked)}
        onMovePicked={(to) =>
          setPlaces(movePlaces(places, picked, to === 'top' ? 0 : places.length))
        }
      />
    </div>
  );
}
