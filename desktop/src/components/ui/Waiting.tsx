import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, RefreshCw, WifiOff } from '../../lib/icons';
import type { Late } from '../../lib/list-sync';
import { Button } from './Button';
import { Skeleton } from './Skeleton';
import './waiting.css';

const times = (count: number) => Array.from({ length: count }, (_, i) => i);
/** The light goes through the blanks one after another, like a wave over the page. */
const turn = (i: number) => ({ '--turn': i }) as React.CSSProperties;

/** Track rows that are on their way. */
export function RowsWait({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden="true">
      {times(count).map((i) => (
        <div key={i} className="flex h-14 items-center gap-4 px-4" style={turn(i)}>
          <Skeleton className="h-10 w-10 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className={`h-3.5 ${['w-1/3', 'w-2/5', 'w-1/4'][i % 3]}`} />
            <Skeleton className={`h-3 ${['w-1/6', 'w-1/5', 'w-1/4'][i % 3]}`} />
          </div>
          <Skeleton className="h-3 w-9" />
        </div>
      ))}
    </div>
  );
}

/** Covers or faces that are on their way. */
export function CardsWait({ count = 10, round = false }: { count?: number; round?: boolean }) {
  return (
    <div aria-hidden="true" className="cards-wait">
      {times(count).map((i) => (
        <div key={i} style={turn(i)}>
          <Skeleton className={`aspect-square w-full ${round ? 'is-round' : 'is-cover'}`} />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** A page of an artist, an album or a playlist before its data: the same places, still blank. */
export function PageWait({ round = false }: { round?: boolean }) {
  return (
    <div aria-hidden="true" className="page-wait">
      <div className="flex flex-wrap items-end gap-8">
        <div style={turn(0)}>
          <Skeleton className={`h-[220px] w-[220px] ${round ? 'is-round' : 'is-cover'}`} />
        </div>
        <div className="min-w-[240px] flex-1 space-y-5 pb-2" style={turn(1)}>
          <Skeleton className="h-14 w-4/5 max-w-[520px]" />
          <Skeleton className="h-4 w-1/2 max-w-[300px]" />
          <Skeleton className="h-11 w-36 rounded-full" />
        </div>
      </div>
      <div className="mt-12">
        <RowsWait count={7} />
      </div>
    </div>
  );
}

/**
 * The server is busy, or (`late`) has not read the list from SoundCloud yet, and is being asked
 * again: what is shown is the copy on the device, or blanks.
 */
export function BusyNote({ late }: { late?: Late | null }) {
  const { t } = useTranslation();
  const words = late?.stopped ? 'errors.listStopped' : 'errors.listLate';
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-[14px] text-white/70">
      <p role="status" className="flex max-w-2xl items-center gap-2.5 leading-relaxed">
        {!late?.stopped && <Loader2 size={16} className="shrink-0 animate-spin" />}
        {late ? `${t(words)} ${t(`${words}Hint`)}` : t('errors.serverBusyWait')}
      </p>
      {late && <AskAgain late={late} />}
    </div>
  );
}

function AskAgain({ late }: { late: Late }) {
  const { t } = useTranslation();
  return (
    <Button className="px-4" disabled={late.asking} onClick={late.ask}>
      {t('common.retry')}
    </Button>
  );
}

/** The same in place of a list that looks empty because of it. */
export function LateList({ icon, late }: { icon: React.ReactNode; late: Late }) {
  const { t } = useTranslation();
  const words = late.stopped ? 'errors.listStopped' : 'errors.listLate';
  return (
    <Nothing icon={icon} title={t(words)} desc={t(`${words}Hint`)}>
      <AskAgain late={late} />
    </Nothing>
  );
}

/** Nothing to show: three empty sleeves, what it means and what to do about it. */
export function Nothing({
  icon,
  title,
  desc,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  desc?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="nothing">
      <div className="nothing-sleeves" aria-hidden="true">
        <span />
        <span />
        <span>{icon}</span>
      </div>
      <p className="text-[22px] font-semibold tracking-[-0.025em] text-white">{title}</p>
      {desc && (
        <p className="max-w-[400px] text-balance text-[14px] leading-relaxed text-white/70">
          {desc}
        </p>
      )}
      {children && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">{children}</div>
      )}
    </div>
  );
}

/** The data of a page did not come. */
export function PageFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <Nothing
        icon={<WifiOff size={40} />}
        title={t('common.pageError')}
        desc={t('common.errorDesc')}
      >
        <Button kind="main" className="px-5" icon={<RefreshCw size={17} />} onClick={onRetry}>
          {t('common.retry')}
        </Button>
      </Nothing>
    </div>
  );
}
