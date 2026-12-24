import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ListeningLeaders,
  ListeningTowers,
  ListeningWeek,
} from '../components/music/ListeningTotals';
import { TrackCard } from '../components/music/TrackCard';
import { TrackListPage } from '../components/music/TrackListPage';
import { HoldButton } from '../components/ui/HoldButton';
import { HorizontalScroll } from '../components/ui/HorizontalScroll';
import { PageLight } from '../components/ui/PageLight';
import { PageTitle } from '../components/ui/PageTitle';
import { Segmented } from '../components/ui/Segmented';
import { api } from '../lib/api';
import { art, durLong } from '../lib/formatters';
import { historyDayName, historyDays, historyEntryToTrack } from '../lib/history';
import { type HistoryEntry, useHistory, useInfiniteScroll } from '../lib/hooks';
import { Loader2, Trash2 } from '../lib/icons';
import {
  countListening,
  coverPages,
  LATEST_PLAYS,
  type ListeningPeriod,
  readListening,
  type ServerStats,
} from '../lib/listening-stats';
import { untilFree } from '../lib/server-busy';
import type { Track } from '../stores/player';

/** The tracks under the days they were last played on, each at its time. */
const Days = React.memo(function Days({
  tracks,
  playedAt,
}: {
  tracks: Track[];
  playedAt: ReadonlyMap<string, number>;
}) {
  const { t, i18n } = useTranslation();
  const days = useMemo(() => historyDays(tracks, playedAt), [tracks, playedAt]);
  // The queue in the order of the page.
  const queue = useMemo(() => days.flatMap((day) => day.tracks), [days]);
  const [time, month] = useMemo(
    () => [
      new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }),
      new Intl.DateTimeFormat(i18n.language, { month: 'long' }),
    ],
    [i18n.language],
  );
  return days.map(({ day, tracks: played }) => (
    <section key={day} className="history-day px-4">
      <header>
        <p className="text-[64px] font-bold leading-[0.9] tracking-[-0.06em] text-white tabular-nums">
          {new Date(day).getDate()}
        </p>
        <h2 className="mt-2 text-[16px] font-semibold text-white">
          {historyDayName(day, i18n.language, t)}
        </h2>
        <p className="mt-0.5 text-[13px] leading-snug text-white/62">
          {month.format(day)}
          <br />
          {t('trackList.meta', {
            count: played.length,
            duration: durLong(played.reduce((sum, tr) => sum + (tr.duration || 0), 0)),
          })}
        </p>
      </header>
      <HorizontalScroll className="!gap-[18px]">
        {played.map((track) => (
          <div key={track.urn} className="w-[152px] shrink-0">
            <p className="history-time">{time.format(playedAt.get(track.urn))}</p>
            <TrackCard track={track} queue={queue} />
          </div>
        ))}
      </HorizontalScroll>
    </section>
  ));
});

/** The totals of a period as the server counted them over the whole history. */
function useServerStats(period: ListeningPeriod) {
  return useQuery({
    queryKey: ['history', 'stats', period],
    queryFn: async () => {
      const utcOffset = -new Date().getTimezoneOffset();
      const stats = await api<ServerStats>(
        `/history/stats?period=${period}&utcOffset=${utcOffset}`,
      );
      // Plays that lasted no time were never measured: then the lengths of the songs tell more.
      if (stats.totals.plays > 0 && !stats.totals.listenedMs) throw new Error('no listening time');
      return stats;
    },
    placeholderData: keepPreviousData,
    retry: 1,
    staleTime: 60_000,
  });
}

const NO_ENTRIES: HistoryEntry[] = [];

/** Plays of the days or months that lie behind the latest ones, a few pieces at a time. */
function useOlderEntries(stats: ServerStats | undefined, period: ListeningPeriod) {
  return useQuery({
    queryKey: ['history', 'older', period],
    enabled: !!stats,
    queryFn: async () => {
      const pieces = coverPages(stats?.timeline ?? []);
      const entries: HistoryEntry[] = [];
      while (pieces.length) {
        const pages = await Promise.all(
          pieces
            .splice(0, 3)
            .map(({ limit, offset }) =>
              api<{ collection: HistoryEntry[] }>(`/history?limit=${limit}&offset=${offset}`),
            ),
        );
        entries.push(...pages.flatMap((page) => page.collection));
      }
      return entries;
    },
    staleTime: 10 * 60_000,
  }).data;
}

/** What was played and when: the days as towers of covers, the leaders, then day by day. */
export function HistoryPage() {
  const { t } = useTranslation();
  const history = useHistory();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<ListeningPeriod>('month');
  const [pointed, setPointed] = useState<string | null>(null);
  // The list loads page by page; the covers of the days want a wider slice of the same plays.
  const wide = useQuery({
    queryKey: ['history', 'wide'],
    queryFn: () => api<{ collection: HistoryEntry[] }>(`/history?limit=${LATEST_PLAYS}&offset=0`),
    retry: untilFree,
    staleTime: 60_000,
  });
  const entries = wide.data?.collection;
  const counted = useServerStats(period);
  const older =
    useOlderEntries(counted.isPlaceholderData ? undefined : counted.data, period) ?? NO_ENTRIES;
  const listening = useMemo(() => {
    if (!entries) return null;
    if (counted.data && !counted.isError) {
      return readListening(counted.data, [...entries, ...older]);
    }
    return counted.isError ? countListening(entries, period) : null;
  }, [entries, older, counted.data, counted.isError, period]);
  const sentinelRef = useInfiniteScroll(
    !!history.hasNextPage,
    !!history.isFetchingNextPage,
    history.fetchNextPage,
  );
  const { tracks, playedAt } = useMemo(() => {
    const at = new Map<string, number>();
    const out: Track[] = [];
    for (const entry of history.entries) {
      if (at.has(entry.scTrackId)) continue;
      at.set(entry.scTrackId, Date.parse(entry.playedAt) || 0);
      out.push(historyEntryToTrack(entry));
    }
    return { tracks: out, playedAt: at };
  }, [history.entries]);

  return (
    <TrackListPage
      title={t('library.history')}
      header={(meta) => (
        <header className="@container relative px-8 pt-12 pb-8">
          <PageLight cover={art(pointed ?? tracks[0]?.artwork_url, 't300x300')} />
          <div className="relative mb-5 flex flex-wrap items-end justify-between gap-4">
            <PageTitle>{t('library.history')}</PageTitle>
            {entries?.length ? (
              <span className="mb-3">
                <Segmented
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { id: 'week', label: t('stats.window7') },
                    { id: 'month', label: t('stats.window30') },
                    { id: 'year', label: t('stats.windowYear') },
                    { id: 'all', label: t('stats.windowAll') },
                  ]}
                />
              </span>
            ) : null}
          </div>
          <div className="relative">
            {listening && listening.stats.plays > 0 ? (
              <ListeningTowers key={period} {...listening} onPoint={setPointed} />
            ) : entries?.length && !listening ? (
              <div className="towers-wait" />
            ) : entries?.length || tracks.length ? (
              <p className="text-[14px] text-white/65">
                {entries?.length ? t('stats.empty') : meta}
              </p>
            ) : null}
          </div>
        </header>
      )}
      tracks={tracks}
      banner={
        listening &&
        listening.stats.plays > 0 && (
          <div className="@container space-y-12 pb-6">
            <ListeningLeaders stats={listening.stats} />
            <ListeningWeek week={listening.week} />
          </div>
        )
      }
      renderRows={(shown) => (
        <div className="@container">
          <Days tracks={shown} playedAt={playedAt} />
        </div>
      )}
      isLoading={history.isLoading}
      busy={history.busy}
      onRetry={history.isError ? () => void history.refetch() : undefined}
      actions={
        tracks.length > 0 && (
          <HoldButton
            icon={<Trash2 size={18} />}
            hint={t('library.clearHistoryHold')}
            onHold={async () => {
              await api('/history', { method: 'DELETE' });
              void queryClient.invalidateQueries({ queryKey: ['history'] });
            }}
          >
            {t('library.clearHistory')}
          </HoldButton>
        )
      }
      footer={
        <div ref={sentinelRef} className="h-12 flex items-center justify-center">
          {history.isFetchingNextPage && (
            <Loader2 size={20} className="text-white/55 animate-spin" />
          )}
        </div>
      }
    />
  );
}
