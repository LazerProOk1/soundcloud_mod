import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { art } from '../../lib/formatters';
import { busiestHour, type ListeningBar, type ListeningStats } from '../../lib/listening-stats';
import { CoverArt } from '../ui/CoverArt';
import { RollingNumber } from '../ui/RollingNumber';
import './listening-totals.css';

/**
 * The days or months of a period as towers of covers, exactly as high as the time listened. Pointed
 * at, a tower tells its own numbers and reports its cover, so the page can take its light.
 */
export function ListeningTowers({
  stats,
  bars,
  change,
  onPoint,
}: {
  stats: ListeningStats;
  bars: ListeningBar[];
  /** Percent more or less than in the period before. */
  change: number | null;
  onPoint: (cover: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const [picked, setPicked] = useState<number | null>(null);
  const bar = picked === null ? undefined : bars[picked];
  const most = Math.max(1, ...bars.map((item) => item.minutes));
  const cover = bar?.covers[0] ?? null;
  useEffect(() => onPoint(cover), [cover, onPoint]);

  const minutes = Math.round(bar ? bar.minutes : stats.minutes);
  const date = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }),
    [i18n.language],
  );
  // A week and a year have room for the names of their days and months.
  const names = useMemo(() => {
    const [first] = bars;
    if (bars.length > 18 || !first) return null;
    const months = first.to > first.from;
    return new Intl.DateTimeFormat(
      i18n.language,
      months ? { month: 'short' } : { weekday: 'short' },
    );
  }, [bars, i18n.language]);
  // How many covers the highest tower has: few bars are wide, so their covers are large.
  const floors = names ? 4 : 9;
  const caption = !bar
    ? [
        t('stats.playsCount', { count: stats.plays }),
        t('stats.artistsCount', { count: stats.artists }),
        change && t(change > 0 ? 'stats.more' : 'stats.less', { percent: Math.abs(change) }),
      ]
        .filter(Boolean)
        .join(', ')
    : `${bar.from === bar.to ? date.format(bar.from) : `${date.format(bar.from)} – ${date.format(bar.to)}`}, ${t('stats.playsCount', { count: bar.plays })}`;

  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-3 text-white">
        <span className="flex items-baseline gap-2.5 text-[34px] font-bold leading-none tracking-[-0.045em]">
          <RollingNumber value={minutes} />
          {t('stats.minutesWord', { count: minutes })}
        </span>
        <span className="text-[14px] text-white/65 tabular-nums">{caption}</span>
      </p>
      <div
        className="towers"
        data-pointed={bar ? '' : undefined}
        data-named={names ? '' : undefined}
        style={{ '--floors': floors } as React.CSSProperties}
        onPointerLeave={() => setPicked(null)}
        aria-hidden="true"
      >
        {bars.map((item, i) => {
          const share = item.plays > 0 ? Math.max(0.05, item.minutes / most) : 0;
          return (
            <span
              key={item.from}
              className="tower"
              data-picked={picked === i || undefined}
              onPointerEnter={() => setPicked(i)}
            >
              {names && <b className="tower-name">{names.format(item.from)}</b>}
              {share > 0 && (
                <span
                  className="tower-body"
                  style={
                    { height: `${share * 100}%`, '--late': `${i * 18}ms` } as React.CSSProperties
                  }
                >
                  {/* Narrow towers have lower floors, so twice as many of them; the rest is cut off. */}
                  {item.covers.length > 0 &&
                    Array.from({ length: Math.ceil(share * floors * 2) }, (_, floor) => (
                      <img
                        // biome-ignore lint/suspicious/noArrayIndexKey: a floor is its place
                        key={floor}
                        src={art(item.covers[floor % item.covers.length], 't120x120') ?? undefined}
                        alt=""
                      />
                    ))}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </>
  );
}

interface Leader {
  key: string;
  title: string;
  subtitle?: string;
  cover: string | null;
  /** Milliseconds, as summarizeListening counts them. */
  time: number;
  to: string | null;
}

/** Three leaders of one kind, the first one largest. */
function Podium({ title, items, round }: { title: string; items: Leader[]; round?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="min-w-0">
      <h2 className="mb-5 text-[24px] font-bold tracking-[-0.035em] text-white">{title}</h2>
      <div className="podium">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={!item.to}
            onClick={() => item.to && navigate(item.to)}
            className={`group min-w-0 enabled:cursor-pointer ${round ? 'text-center' : 'text-left'}`}
          >
            <CoverArt round={round} src={art(item.cover, 't300x300')} alt={item.title} />
            <span className="mt-3 block truncate text-[14.5px] font-semibold text-white">
              {item.title}
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-white/62 tabular-nums">
              {Math.max(1, Math.round(item.time / 60_000))} {t('stats.minShort', 'min')}
              {item.subtitle && `, ${item.subtitle}`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ListeningLeaders({ stats }: { stats: ListeningStats }) {
  const { t } = useTranslation();
  return (
    <div className="leaders">
      <Podium
        round
        title={t('stats.topArtists', 'Top artists')}
        items={stats.topArtists.map((artist) => ({
          key: artist.urn ?? artist.name,
          title: artist.name,
          cover: artist.cover,
          time: artist.minutes,
          to: artist.urn && `/user/${encodeURIComponent(artist.urn)}`,
        }))}
      />
      <Podium
        title={t('stats.topTracks', 'Top tracks')}
        items={stats.topTracks.map((track) => ({
          key: track.urn,
          title: track.title,
          subtitle: track.artist,
          cover: track.cover,
          time: track.minutes,
          to: `/track/${encodeURIComponent(track.urn)}`,
        }))}
      />
    </div>
  );
}

const HOURS = [0, 6, 12, 18];

/**
 * The hours of a week as a punched card: the bigger a dot, the more was played at that hour. Pointed
 * at, a dot tells its own hour; at rest the card tells the busiest one.
 */
export function ListeningWeek({ week }: { week: number[][] }) {
  const { t, i18n } = useTranslation();
  const [picked, setPicked] = useState<{ day: number; hour: number } | null>(null);
  const [short, long] = useMemo(() => {
    // The first of January 2024 was a Monday.
    const names = (weekday: 'short' | 'long') => {
      const format = new Intl.DateTimeFormat(i18n.language, { weekday });
      return week.map((_, day) => {
        return format.format(new Date(2024, 0, day + 1));
      });
    };
    return [names('short'), names('long')];
  }, [i18n.language, week]);
  const busiest = useMemo(() => busiestHour(week), [week]);
  if (!busiest) return null;
  const { day, hour } = picked ?? busiest;
  const plays = week[day][hour];
  const told = `${long[day]}, ${hour}:00–${hour + 1}:00, ${t('stats.playsCount', { count: plays })}`;

  return (
    <div>
      <h2 className="text-[24px] font-bold tracking-[-0.035em] text-white">
        {t('stats.whenTitle')}
      </h2>
      <p className="mt-1 mb-5 text-[14px] text-white/65 tabular-nums">
        {picked
          ? told.charAt(0).toUpperCase() + told.slice(1)
          : t('stats.whenMost', { when: told })}
      </p>
      <div
        className="week-card"
        role="img"
        aria-label={t('stats.whenMost', { when: told })}
        onPointerLeave={() => setPicked(null)}
      >
        {week.map((hours, d) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a weekday is its place
          <div key={d} className="week-row">
            <span className="week-day">{short[d]}</span>
            {hours.map((count, h) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: an hour is its place
                key={h}
                className="week-hour"
                data-picked={(picked?.day === d && picked.hour === h) || undefined}
                onPointerEnter={() => setPicked({ day: d, hour: h })}
              >
                {/* The area of a dot follows the plays, not its width. */}
                <i
                  data-none={!count || undefined}
                  style={count ? { scale: `${0.3 + 0.7 * Math.sqrt(count / busiest.plays)}` } : {}}
                />
              </span>
            ))}
          </div>
        ))}
        <div className="week-row" aria-hidden="true">
          <span />
          {HOURS.map((from) => (
            <span key={from} className="week-tick">
              {from}:00
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
