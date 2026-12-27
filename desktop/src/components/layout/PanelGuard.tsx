import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { RefreshCw } from '../../lib/icons';
import { reportProblem } from '../../lib/report';
import { usePlayerStore } from '../../stores/player';
import { AppErrorBoundary } from '../AppErrorBoundary';
import { Button } from '../ui/Button';

/** Said in the place of a panel that broke. */
export function PanelCrash({ name, onRetry }: { name: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <div role="alert" className="min-w-0">
        <p className="text-[14.5px] font-semibold text-white">{t('errors.panelTitle')}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-white/62">{t('errors.panelBody')}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button icon={<RefreshCw size={16} />} onClick={onRetry}>
          {t('common.retry')}
        </Button>
        <Button kind="quiet" onClick={() => reportProblem(`${name} crash`)}>
          {t('settings.reportShort')}
        </Button>
      </div>
    </>
  );
}

/**
 * A panel that is always in the window: when it breaks, `instead` takes its place. It is tried
 * again with the next track, for it is mostly the track that a panel cannot draw.
 */
export function StandingPanel({
  instead,
  children,
}: {
  instead: (retry: () => void) => ReactNode;
  children: ReactNode;
}) {
  const urn = usePlayerStore((s) => s.currentTrack?.urn);
  return (
    <AppErrorBoundary instead={instead} resetKey={urn}>
      {children}
    </AppErrorBoundary>
  );
}

/** A panel over the window: when it breaks, it closes with a message, and can be opened again. */
export function FloatingPanel({
  name,
  open,
  onClose,
  children,
}: {
  name: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const broke = () => {
    // Closed, it may break once more: it is drawn to play its closing.
    if (!open) return;
    onClose();
    toast.error(t('errors.panelTitle'), {
      description: t('errors.panelBody'),
      action: {
        label: t('settings.reportShort'),
        onClick: () => reportProblem(`${name} crash`),
      },
    });
  };
  return (
    <AppErrorBoundary instead={() => null} resetKey={open} onError={broke}>
      {children}
    </AppErrorBoundary>
  );
}
