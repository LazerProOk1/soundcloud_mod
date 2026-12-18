import * as Dialog from '@radix-ui/react-dialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListeningStatsPanel } from '../components/music/ListeningStatsPanel';
import { TrackListPage } from '../components/music/TrackListPage';
import { api } from '../lib/api';
import { historyEntryToTrack } from '../lib/history';
import { type HistoryEntry, useHistory, useInfiniteScroll } from '../lib/hooks';
import { Clock, Loader2, Trash2 } from '../lib/icons';
import type { Track } from '../stores/player';

/** Listening history as a regular track list (latest first, each track once). */
export function HistoryPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [statsOpen, setStatsOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState(false);
  const history = useHistory();
  // Widen the slice of recent plays only when someone opens the listening totals.
  const statsHistory = useQuery({
    queryKey: ['history', 'stats'],
    queryFn: () => api<{ collection: HistoryEntry[] }>('/history?limit=200&offset=0'),
    staleTime: 60_000,
    enabled: statsOpen,
  });
  const sentinelRef = useInfiniteScroll(
    !!history.hasNextPage,
    !!history.isFetchingNextPage,
    history.fetchNextPage,
  );
  const tracks = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const entry of history.entries) {
      if (seen.has(entry.scTrackId)) continue;
      seen.add(entry.scTrackId);
      out.push(historyEntryToTrack(entry));
    }
    return out;
  }, [history.entries]);

  const clearHistory = async () => {
    setClearing(true);
    setClearError(false);
    try {
      await api('/history', { method: 'DELETE', silent: true });
      setConfirm(false);
      setStatsOpen(false);
      void qc.invalidateQueries({ queryKey: ['history'] });
    } catch {
      setClearError(true);
    } finally {
      setClearing(false);
    }
  };

  return (
    <Dialog.Root
      open={confirm}
      onOpenChange={(open) => {
        if (clearing) return;
        setConfirm(open);
        setClearError(false);
      }}
    >
      <TrackListPage
        title={t('library.history')}
        tile={
          <div className="workspace-icon-tile">
            <Clock size={72} />
          </div>
        }
        tracks={tracks}
        banner={
          tracks.length > 0 && (
            <details
              className="workspace-listening-totals"
              onToggle={(event) => setStatsOpen(event.currentTarget.open)}
            >
              <summary>{t('stats.title')}</summary>
              {statsOpen &&
                (statsHistory.isError ? (
                  <div className="workspace-error">
                    <p role="status">{t('common.error')}</p>
                    <button
                      type="button"
                      className="workspace-action"
                      onClick={() => void statsHistory.refetch()}
                    >
                      {t('common.retry')}
                    </button>
                  </div>
                ) : statsHistory.isPending ? (
                  <p className="workspace-state" role="status">
                    {t('common.loading')}
                  </p>
                ) : (
                  <ListeningStatsPanel entries={statsHistory.data?.collection ?? []} />
                ))}
            </details>
          )
        }
        emptyMessage={t('library.historyEmpty')}
        onRetry={history.isError ? () => void history.refetch() : undefined}
        isLoading={history.isLoading}
        actions={
          tracks.length > 0 && (
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label={t('library.clearHistory')}
                className="workspace-action"
              >
                <Trash2 size={19} aria-hidden="true" />
              </button>
            </Dialog.Trigger>
          )
        }
        footer={
          <div ref={sentinelRef} className="h-12 flex items-center justify-center">
            {history.isFetchingNextPage && (
              <Loader2 size={20} className="text-white/30 animate-spin" />
            )}
          </div>
        }
      />
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/65" />
        <Dialog.Content className="workspace-dialog fixed z-[80] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] max-w-[94vw] p-6 outline-none">
          <Dialog.Title className="text-xl font-bold">{t('library.clearHistory')}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-[var(--studio-muted,#a5a9b8)]">
            {t('library.clearHistoryConfirm')}
          </Dialog.Description>
          {clearError && (
            <p role="status" className="mt-3 text-sm text-rose-300">
              {t('library.clearHistoryFailed')}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <Dialog.Close disabled={clearing} className="workspace-dialog-cancel h-10 px-4 text-sm">
              {t('common.cancel')}
            </Dialog.Close>
            <button
              type="button"
              disabled={clearing}
              className="ui-destructive h-10 rounded-lg px-4 text-sm font-semibold"
              onClick={() => void clearHistory()}
            >
              {clearing ? t('common.loading') : t('library.clearHistory')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
