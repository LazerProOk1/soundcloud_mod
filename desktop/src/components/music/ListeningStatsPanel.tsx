import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { HistoryEntry } from '../../lib/hooks';
import { summarizeListening } from '../../lib/listening-stats';
import { Segmented } from '../ui/Segmented';

const WINDOW_30 = '30';
const WINDOW_ALL = 'all';
type StatsWindow = typeof WINDOW_30 | typeof WINDOW_ALL;

function formatMinutes(ms: number): number {
  return Math.max(1, Math.round(ms / 60_000));
}

/** Totals and leaders for the listening history, between the header and the track table. */
export function ListeningStatsPanel({ entries }: { entries: HistoryEntry[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [statsWindow, setStatsWindow] = useState<StatsWindow>(WINDOW_30);
  const stats = useMemo(
    () => summarizeListening(entries, { days: statsWindow === WINDOW_ALL ? 0 : 30 }),
    [entries, statsWindow],
  );

  return (
    <section className="workspace-listening-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="workspace-caption">{t('stats.scope')}</p>
        <Segmented
          value={statsWindow}
          onChange={setStatsWindow}
          options={[
            { id: WINDOW_30, label: t('stats.window30', '30 days') },
            { id: WINDOW_ALL, label: t('stats.windowAll', 'All time') },
          ]}
        />
      </div>

      {stats.plays === 0 ? (
        <p className="workspace-caption">
          {t('stats.empty', 'Nothing played in this period yet.')}
        </p>
      ) : (
        <>
          <div className="workspace-metrics">
            <p>{t('stats.playCount', { count: stats.plays })}</p>
            <p>{t('stats.minuteCount', { count: stats.minutes })}</p>
            <p>{t('stats.artistCount', { count: stats.artists })}</p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <h3 className="workspace-caption font-medium">{t('stats.topArtists')}</h3>
              {stats.topArtists.map((artist) => (
                <button
                  key={artist.urn ?? artist.name}
                  type="button"
                  disabled={!artist.urn}
                  onClick={
                    artist.urn
                      ? () => navigate(`/user/${encodeURIComponent(artist.urn as string)}`)
                      : undefined
                  }
                  className="press flex items-baseline justify-between gap-3 rounded-lg px-1 py-1 text-left text-[13px] text-white/80 enabled:cursor-pointer enabled:hover:text-white"
                >
                  <span className="truncate">{artist.name}</span>
                  <span className="shrink-0 tabular-nums text-white/40">
                    {formatMinutes(artist.minutes)} {t('stats.minShort', 'min')}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="workspace-caption font-medium">{t('stats.topTracks')}</h3>
              {stats.topTracks.map((track) => (
                <button
                  key={track.urn}
                  type="button"
                  onClick={() => navigate(`/track/${encodeURIComponent(track.urn)}`)}
                  className="press flex items-baseline justify-between gap-3 rounded-lg px-1 py-1 text-left text-[13px] text-white/80 cursor-pointer hover:text-white"
                >
                  <span className="truncate">
                    {track.title}
                    <span className="text-white/40"> · {track.artist}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-white/40">
                    {formatMinutes(track.minutes)} {t('stats.minShort', 'min')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
