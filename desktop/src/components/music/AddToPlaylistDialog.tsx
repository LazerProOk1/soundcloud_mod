import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { art } from '../../lib/formatters';
import {
  type Playlist,
  useAddToPlaylist,
  useCreatePlaylist,
  useInfiniteScroll,
  useMyPlaylists,
} from '../../lib/hooks';
import { Check, Globe, Loader2, Lock, Plus } from '../../lib/icons';
import { PlaylistAppendError } from '../../lib/playlist-append';
import { isBeingMade } from '../../lib/playlist-list';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { Skeleton } from '../ui/Skeleton';
import { Sleeve } from '../ui/Sleeve';

interface AddToPlaylistDialogProps {
  trackUrns: string[];
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const PlaylistOption = React.memo(function PlaylistOption({
  playlist,
  onSelect,
  loading,
  checking,
  containsAll,
  containsSome,
}: {
  playlist: Playlist;
  onSelect: (p: Playlist) => void;
  loading: boolean;
  checking: boolean;
  containsAll: boolean;
  containsSome: boolean;
}) {
  const { t } = useTranslation();
  const cover = art(playlist.artwork_url ?? playlist.tracks?.[0]?.artwork_url, 'small');

  return (
    <button
      type="button"
      onClick={() => onSelect(playlist)}
      disabled={loading}
      aria-busy={checking || undefined}
      className="flex w-full items-center gap-3.5 rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-white/[0.07] disabled:opacity-50 cursor-pointer"
    >
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[9px] bg-white/[0.06]">
        {cover ? (
          <img src={cover} alt="" className="w-full h-full object-cover" />
        ) : (
          <Sleeve name={playlist.title} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-1.5 text-[15px] font-medium text-white">
          <span className="truncate">{playlist.title}</span>
          {playlist.sharing === 'private' && (
            <Lock size={13} className="shrink-0 text-white/60" aria-label={t('playlist.private')} />
          )}
        </p>
        <p className="mt-0.5 text-[13px] text-white/65">
          {t('import.tracksCount', { count: playlist.track_count })}
          {containsSome && `, ${t('playlist.containsSome')}`}
        </p>
      </div>
      {checking ? (
        <Loader2 size={18} className="shrink-0 animate-spin text-white/70" />
      ) : (
        containsAll && (
          <span
            title={t('playlist.alreadyAdded')}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-black"
          >
            <Check size={14} />
          </span>
        )
      )}
    </button>
  );
});

/* ── Inline Create Form ──────────────────────────────────────── */

const CreatePlaylistForm = React.memo(function CreatePlaylistForm({
  trackUrns,
  onCreated,
}: {
  trackUrns: string[];
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const createPlaylist = useCreatePlaylist();

  const handleSubmit = useCallback(() => {
    const title = name.trim();
    if (!title) return;
    createPlaylist.mutate(
      { title, sharing: isPrivate ? 'private' : 'public', trackUrns },
      {
        onSuccess: (made) => {
          toast.success(t(made ? 'playlist.created' : 'playlist.createdSoon'));
          onCreated();
        },
      },
    );
  }, [name, isPrivate, trackUrns, createPlaylist, onCreated, t]);

  return (
    <div className="ui-card mb-3 space-y-3 rounded-[16px] p-4">
      <input
        ref={inputRef}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
        placeholder={t('playlist.playlistName')}
        className="sheet-input w-full"
        autoFocus
        disabled={createPlaylist.isPending}
      />
      <div className="flex items-center justify-between gap-3">
        <Button
          kind="quiet"
          className="-ml-2 px-2.5"
          icon={isPrivate ? <Lock size={17} /> : <Globe size={17} />}
          onClick={() => setIsPrivate((v) => !v)}
        >
          {isPrivate ? t('playlist.private') : t('playlist.public')}
        </Button>
        <Button
          kind="main"
          className="px-5"
          onClick={handleSubmit}
          disabled={!name.trim() || createPlaylist.isPending}
        >
          {createPlaylist.isPending ? t('playlist.creating') : t('playlist.create')}
        </Button>
      </div>
    </div>
  );
});

/* ── Main Dialog ─────────────────────────────────────────────── */

/** What is inside. Mounted only while open: a card carries this dialog, and there are dozens of cards. */
function PlaylistChoice({ trackUrns, onDone }: { trackUrns: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [showCreate, setShowCreate] = useState(false);
  const { playlists, isPending, isError, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useMyPlaylists();
  const end = useInfiniteScroll(hasNextPage, isFetchingNextPage, fetchNextPage);
  const addToPlaylist = useAddToPlaylist();
  const normalizedTrackUrns = useMemo(() => [...new Set(trackUrns)], [trackUrns]);

  const playlistMembership = useMemo(() => {
    const entries = new Map<string, { containsAll: boolean; containsSome: boolean }>();

    for (const playlist of playlists) {
      // Embedded tracks are only a visual hint. The write checks the full list anew.
      const existingSet = new Set(playlist.tracks?.map((t) => t.urn) ?? []);
      const matchedCount = normalizedTrackUrns.filter((urn) => existingSet.has(urn)).length;
      entries.set(playlist.urn, {
        containsAll: normalizedTrackUrns.length > 0 && matchedCount === normalizedTrackUrns.length,
        containsSome: matchedCount > 0 && matchedCount < normalizedTrackUrns.length,
      });
    }

    return entries;
  }, [playlists, normalizedTrackUrns]);

  const handleSelect = (playlist: Playlist) => {
    if (addToPlaylist.isPending || normalizedTrackUrns.length === 0) return;
    if (isBeingMade(playlist.urn)) {
      toast.info(t('playlist.stillMaking'));
      return;
    }
    addToPlaylist.mutate(
      { playlistUrn: playlist.urn, newTrackUrns: normalizedTrackUrns },
      {
        onSuccess: (outcome) => {
          if (outcome === 'already-added') toast.info(t('playlist.alreadyInPlaylist'));
          else toast.success(t('playlist.addedToPlaylist'));
          onDone();
        },
        onError: (error) => {
          if (error instanceof PlaylistAppendError) {
            toast.error(
              t(error.reason === 'capacity' ? 'playlist.appendFull' : 'playlist.appendUnverified'),
            );
          } else {
            // A timeout after sending PUT may mean the server applied it.
            toast.error(t('playlist.appendUnconfirmed'));
          }
        },
      },
    );
  };

  return (
    <>
      {showCreate ? (
        <CreatePlaylistForm trackUrns={trackUrns} onCreated={onDone} />
      ) : (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="flex w-full items-center gap-3.5 rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-white/[0.07] cursor-pointer"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-[9px] bg-white text-black">
            <Plus size={20} />
          </span>
          <span className="text-[15px] font-medium text-white">{t('playlist.newPlaylist')}</span>
        </button>
      )}

      <div>
        {isPending ? (
          <div className="space-y-2 px-3 py-2">
            {['a', 'b', 'c', 'd'].map((row) => (
              <div key={row} className="flex h-12 items-center gap-3.5">
                <Skeleton className="h-12 w-12 rounded-[9px]" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))}
          </div>
        ) : isError && playlists.length === 0 ? (
          <div className="flex items-center justify-between gap-4 px-3 py-6">
            <p className="text-[14px] text-white/70">{t('playlist.loadFailed')}</p>
            <Button onClick={() => void refetch()} className="shrink-0 px-5">
              {t('common.retry')}
            </Button>
          </div>
        ) : playlists.length === 0 ? (
          <p className="px-3 py-8 text-[14px] text-white/70">{t('playlist.noPlaylists')}</p>
        ) : (
          <div className="space-y-0.5">
            {playlists.map((p) => (
              <PlaylistOption
                key={p.urn}
                playlist={p}
                onSelect={handleSelect}
                loading={addToPlaylist.isPending || normalizedTrackUrns.length === 0}
                checking={addToPlaylist.isPending && addToPlaylist.variables?.playlistUrn === p.urn}
                containsAll={playlistMembership.get(p.urn)?.containsAll ?? false}
                containsSome={playlistMembership.get(p.urn)?.containsSome ?? false}
              />
            ))}
            <div
              ref={end}
              className={isFetchingNextPage ? 'flex h-12 items-center justify-center' : 'h-px'}
            >
              {isFetchingNextPage && <Loader2 size={18} className="animate-spin text-white/60" />}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export const AddToPlaylistDialog = React.memo(function AddToPlaylistDialog({
  trackUrns,
  children,
  open: openProp,
  onOpenChange,
}: AddToPlaylistDialogProps) {
  const { t } = useTranslation();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = (v: boolean) => {
    if (openProp === undefined) setInternalOpen(v);
    onOpenChange?.(v);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t('playlist.addToPlaylist')}
      width={440}
      trigger={children}
    >
      <div className="-mx-3">
        <PlaylistChoice trackUrns={trackUrns} onDone={() => setOpen(false)} />
      </div>
    </Sheet>
  );
});
