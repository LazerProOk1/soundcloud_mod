import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { TrackListPage } from '../components/music/TrackListPage';
import { TrackTableRow } from '../components/music/TrackTableRow';
import { PlaylistEditor } from '../components/playlist/PlaylistEditor';
import { Button } from '../components/ui/Button';
import { CopyIconAction } from '../components/ui/CopyIconAction';
import { Sheet } from '../components/ui/Sheet';
import { Sleeve } from '../components/ui/Sleeve';
import { useBurst } from '../components/ui/useBurst';
import { Nothing, PageWait } from '../components/ui/Waiting';
import { art, dateFormatted, fc } from '../lib/formatters';
import {
  useCreatePlaylist,
  useDeletePlaylist,
  usePlaylist,
  usePlaylistTracks,
  useUpdatePlaylistTracks,
} from '../lib/hooks';
import { Heart, ListMusic, ListPlus, Loader2, Pencil } from '../lib/icons';
import { setMark, useMark } from '../lib/marks';
import { getOfflinePlaylist, rememberPlaylist } from '../lib/offline-index';
import { PLAYLIST_LIMIT } from '../lib/playlist-append';
import { isBeingMade } from '../lib/playlist-list';
import { saveFailure } from '../lib/playlist-save';
import { getAppMode } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';
import type { Track } from '../stores/player';
import { usePlaylistDraftStore } from '../stores/playlist-draft';

/* ── Playlist Like chip (compact icon+count) ─────────────── */

const PlaylistLikeBtn = React.memo(
  ({ playlistUrn, count }: { playlistUrn: string; count?: number }) => {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const { on: liked } = useMark(playlistUrn);
    /** What the listener's own like adds to the number that came with the page. */
    const [mine, setMine] = useState(0);
    // biome-ignore lint/correctness/useExhaustiveDependencies: a fresh number already counts the like
    useEffect(() => setMine(0), [count]);

    const toggle = async () => {
      const step = liked ? -1 : 1;
      setMine((n) => n + step);
      if (!(await setMark(qc, playlistUrn, !liked))) setMine((n) => n - step);
    };
    const likes = (count ?? 0) + mine;

    const ref = useRef<HTMLButtonElement>(null);
    useBurst(ref, liked);

    return (
      <button
        ref={ref}
        type="button"
        data-ice-burst
        onClick={toggle}
        aria-label={t('tray.like')}
        aria-pressed={liked}
        className={`inline-flex items-center gap-1.5 h-10 px-2 rounded-full text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
          liked ? 'text-accent' : 'text-white/60 hover:text-white'
        }`}
      >
        <Heart size={22} fill={liked ? 'currentColor' : 'none'} />
        {likes > 0 && <span>{fc(likes)}</span>}
      </button>
    );
  },
);

/* ── Sortable row for own playlists (drag anywhere on the row) ── */

/** Enter does not lift a row: it presses the button of the row that has the focus. */
const LIFT_KEYS = {
  start: [KeyboardCode.Space],
  cancel: [KeyboardCode.Esc],
  end: [KeyboardCode.Space, KeyboardCode.Enter, KeyboardCode.Tab],
};

const SortableRow = React.memo(function SortableRow({
  track,
  index,
  queue,
  onRemove,
  removeLabel,
}: {
  track: Track;
  index: number;
  queue: Track[];
  onRemove: (track: Track) => void;
  removeLabel: string;
}) {
  // No `attributes`: their role=button would get the global press-squeeze on the whole row.
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: track.urn,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        zIndex: isDragging ? 50 : undefined,
        position: 'relative',
      }}
      {...listeners}
    >
      <TrackTableRow
        track={track}
        index={index}
        queue={queue}
        onRemove={onRemove}
        removeLabel={removeLabel}
      />
    </div>
  );
});

/* ── Main: PlaylistPage ──────────────────────────────────── */

export const PlaylistPage = React.memo(() => {
  const { urn } = useParams<{ urn: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const myUrn = useAuthStore((s) => s.user?.urn);
  const {
    data: livePlaylist,
    isLoading: playlistLoading,
    isError: playlistFailed,
    refetch: refetchPlaylist,
  } = usePlaylist(urn);
  const {
    tracks: playlistTracks,
    isLoading: tracksLoading,
    isError: tracksFailed,
    isSuccess: tracksReady,
    late,
    refetch: refetchTracks,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchStatus,
    fetchNextPage,
  } = usePlaylistTracks(urn);
  const updateTracks = useUpdatePlaylistTracks(urn);
  const deletePlaylist = useDeletePlaylist();
  const createPlaylist = useCreatePlaylist();
  const editing = usePlaylistDraftStore((s) => !!urn && !!s.open[urn]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // The last copy seen online opens the page at once (and without a network); the server
  // answer replaces it when it arrives.
  const { data: saved } = useQuery({
    queryKey: ['offline-playlist', urn],
    queryFn: () => getOfflinePlaylist<NonNullable<typeof livePlaylist>>(urn!),
    enabled: !!urn,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const playlist = livePlaylist ?? saved?.playlist;
  const onlineReady =
    !!livePlaylist &&
    !playlistLoading &&
    !tracksLoading &&
    // The saved copy stays until the server has read more than it holds.
    !(late && (saved?.tracks.length ?? 0) > playlistTracks.length);
  const isOwner = !!playlist && !!myUrn && playlist.user.urn === myUrn;
  const making = !!playlist && isBeingMade(playlist.urn);

  const serverTracks: Track[] = React.useMemo(() => {
    if (onlineReady && livePlaylist) {
      return playlistTracks.length > 0 ? playlistTracks : (livePlaylist.tracks ?? []);
    }
    return saved?.tracks ?? [];
  }, [onlineReady, livePlaylist, playlistTracks, saved]);

  // Save the full list once every page is in, for the next (possibly offline) visit.
  useEffect(() => {
    if (!onlineReady || !livePlaylist || making || hasNextPage || late || tracksFailed) return;
    const list = playlistTracks.length > 0 ? playlistTracks : (livePlaylist.tracks ?? []);
    if (list.length > 0) void rememberPlaylist(livePlaylist, list);
  }, [onlineReady, livePlaylist, making, playlistTracks, hasNextPage, late, tracksFailed]);

  // Local track order for DnD
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  // Skip server sync while a debounced mutation is pending
  const pendingMutationRef = useRef(false);
  useEffect(() => {
    if (!pendingMutationRef.current) setLocalTracks(serverTracks);
  }, [serverTracks]);

  // Debounced mutation: accumulate rapid changes, only send the latest state
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout>>(null!);
  const debouncedUpdate = useCallback(
    (tracks: Track[], successMsg?: string) => {
      pendingMutationRef.current = true;
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        const urns = (list: Track[]) => list.map((x) => x.urn);
        updateTracks.mutate(
          { base: urns(serverTracks), mine: urns(tracks) },
          {
            onSuccess: () => {
              pendingMutationRef.current = false;
              if (successMsg) toast.success(successMsg);
            },
            onError: (error) => {
              pendingMutationRef.current = false;
              toast.error(saveFailure(error));
              // Revert to server state on error
              setLocalTracks(serverTracks);
            },
          },
        );
      }, 600);
    },
    [updateTracks, serverTracks],
  );

  const tracks = isOwner ? localTracks : serverTracks;
  // An answer without songs for a playlist that has them is a failure, not an empty playlist.
  const tracksMissing =
    tracksReady && !late && playlistTracks.length === 0 && !!livePlaylist?.track_count;
  const pagesCome =
    playlistLoading ||
    tracksLoading ||
    (hasNextPage && !isFetchNextPageError) ||
    // The local order takes the new pages a moment later.
    tracks.length < serverTracks.length;
  const rest =
    pagesCome && (onlineReady || !saved) ? 'soon' : pagesCome || late ? 'later' : undefined;
  // Reorder/remove submits the entire list; partial results must remain read-only.
  const canEditTracks = isOwner && !making && onlineReady && tracksReady && !hasNextPage && !late;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: LIFT_KEYS,
    }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = localTracks.findIndex((t) => t.urn === active.id);
    const newIndex = localTracks.findIndex((t) => t.urn === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const newTracks = [...localTracks];
    const [moved] = newTracks.splice(oldIndex, 1);
    newTracks.splice(newIndex, 0, moved);
    setLocalTracks(newTracks);
    debouncedUpdate(newTracks, t('playlist.reordered'));
  };

  const handleRemoveTrack = useCallback(
    (track: Track) => {
      setLocalTracks((prev) => {
        const next = prev.filter((x) => x.urn !== track.urn);
        debouncedUpdate(next, t('playlist.trackRemoved'));
        return next;
      });
    },
    [debouncedUpdate, t],
  );

  if (!playlist && playlistFailed) {
    return (
      <Nothing
        icon={<ListMusic size={40} />}
        title={t(getAppMode() === 'offline' ? 'offline.playlistNotSaved' : 'trackList.loadFailed')}
      >
        <Button kind="main" className="px-5" onClick={() => void refetchPlaylist()}>
          {t('common.retry')}
        </Button>
      </Nothing>
    );
  }
  if (!playlist) {
    return <PageWait />;
  }
  const cover = art(playlist.artwork_url, 't500x500') ?? art(tracks[0]?.artwork_url, 't500x500');

  const handleDelete = () => {
    deletePlaylist.mutate(playlist.urn, {
      onSuccess: () => {
        toast.success(t('playlist.deleted'));
        usePlaylistDraftStore.getState().close(playlist.urn);
        navigate(-1);
      },
    });
  };

  const askDelete = () => setShowDeleteConfirm(true);
  const copyToMine = () =>
    createPlaylist.mutate(
      {
        title: playlist.title,
        sharing: 'private',
        trackUrns: tracks.slice(0, PLAYLIST_LIMIT).map((x) => x.urn),
      },
      {
        onSuccess: (made) => {
          toast.success(t(made ? 'playlist.copied' : 'playlist.createdSoon'));
          if (made) navigate(`/playlist/${encodeURIComponent(made.urn)}`);
        },
      },
    );

  return (
    <>
      {editing && isOwner && livePlaylist ? (
        <PlaylistEditor playlist={livePlaylist} onDelete={askDelete} />
      ) : (
        <TrackListPage
          // The API sends ALBUM / EP / SINGLE / COMPILATION / PLAYLIST: show it in the app's language.
          kind={t(`artist.kind.${(playlist.playlist_type ?? '').toLowerCase()}`, {
            defaultValue: t('sidebar.playlist'),
          })}
          title={playlist.title}
          colorFrom={cover}
          tile={
            cover ? (
              <img src={cover} alt="" className="w-full h-full object-cover" />
            ) : (
              <Sleeve name={playlist.title} />
            )
          }
          subtitle={
            <button
              type="button"
              onClick={() => navigate(`/user/${encodeURIComponent(playlist.user.urn)}`)}
              className="inline-flex items-center gap-2 font-semibold hover:underline cursor-pointer"
            >
              {playlist.user.avatar_url && (
                <img
                  src={art(playlist.user.avatar_url, 'small') ?? ''}
                  alt=""
                  className="w-6 h-6 rounded-full"
                />
              )}
              {playlist.user.username}
              {playlist.created_at && (
                <span className="font-normal text-white/60">
                  · {dateFormatted(playlist.created_at)}
                </span>
              )}
            </button>
          }
          description={playlist.description ?? undefined}
          tracks={tracks}
          isLoading={tracksLoading && !making}
          late={making ? null : late}
          banner={
            making && (
              <p role="status" className="text-[14px] text-white/70">
                {t('playlist.stillMaking')}
              </p>
            )
          }
          // The server may not have counted the songs that came past it.
          totalCount={Math.max(playlist.track_count ?? 0, tracks.length)}
          onRetry={
            (tracksFailed && !isFetchNextPageError) || tracksMissing
              ? () => void refetchTracks()
              : undefined
          }
          onRetryMore={
            isFetchNextPageError && fetchStatus === 'idle'
              ? () => void fetchNextPage({ cancelRefetch: false })
              : undefined
          }
          downloadable={playlist.urn}
          rest={rest}
          actions={
            <>
              {!making && (
                <PlaylistLikeBtn playlistUrn={playlist.urn} count={playlist.likes_count} />
              )}
              <CopyIconAction url={playlist.permalink_url} variant="round" />
              {isOwner ? (
                livePlaylist &&
                !making && (
                  <Button
                    className="ml-1 px-4"
                    icon={<Pencil size={17} />}
                    onClick={() => usePlaylistDraftStore.getState().edit(playlist.urn)}
                  >
                    {t('playlist.edit')}
                  </Button>
                )
              ) : (
                <Button
                  kind="quiet"
                  icon={<ListPlus size={22} />}
                  title={t('playlist.copyMine')}
                  aria-label={t('playlist.copyMine')}
                  disabled={!onlineReady || hasNextPage || !!late || createPlaylist.isPending}
                  onClick={copyToMine}
                />
              )}
            </>
          }
          renderRows={
            canEditTracks
              ? (shown) => (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={shown.map((x) => x.urn)}
                      strategy={verticalListSortingStrategy}
                    >
                      {shown.map((track, i) => (
                        <SortableRow
                          key={track.urn}
                          track={track}
                          index={i}
                          queue={shown}
                          onRemove={handleRemoveTrack}
                          removeLabel={t('playlist.removeTrack')}
                        />
                      ))}
                    </SortableContext>
                  </DndContext>
                )
              : undefined
          }
          footer={
            isFetchingNextPage ? (
              <div className="flex justify-center py-4">
                <Loader2 size={20} className="animate-spin text-white/55" />
              </div>
            ) : null
          }
        />
      )}

      {/* ── Delete confirmation ────────────────────── */}
      <Sheet
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={t('playlist.delete')}
        width={460}
        footer={
          <>
            <Button kind="quiet" className="-ml-3 px-3" onClick={() => setShowDeleteConfirm(false)}>
              {t('common.cancel')}
            </Button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deletePlaylist.isPending}
              className="press ui-destructive h-[var(--control)] rounded-[12px] px-5 text-[14px] font-semibold cursor-pointer"
            >
              {deletePlaylist.isPending ? t('common.loading') : t('playlist.delete')}
            </button>
          </>
        }
      >
        <p className="text-[15px] leading-relaxed text-white/75">
          {t('playlist.deleteConfirm', { title: playlist.title })}
        </p>
      </Sheet>
    </>
  );
});
