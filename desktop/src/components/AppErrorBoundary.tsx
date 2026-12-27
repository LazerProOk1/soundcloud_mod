import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from '../lib/icons';
import { reportProblem } from '../lib/report';
import { Button } from './ui/Button';
import { PILL_BTN } from './ui/buttonClass';
import { Nothing } from './ui/Waiting';

/** Rendered whenever the UI cannot continue: a startup failure or an error inside React. */
export function CrashScreen({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const details = (
    error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  ).slice(0, 400);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-6">
      <div className="ui-card flex w-full max-w-lg flex-col gap-4 rounded-2xl p-6">
        <h1 className="text-[17px] font-semibold text-white">
          {t('errors.crashTitle', 'Something went wrong')}
        </h1>
        <p className="text-[13px] leading-relaxed text-white/60">
          {t(
            'errors.crashBody',
            'The screen hit an unexpected error. Reload to continue; the details are below if it happens again.',
          )}
        </p>
        <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-black/30 p-3 text-[12px] text-white/55">
          {details}
        </pre>
        <div className="flex gap-2">
          <button
            type="button"
            className="ui-primary press inline-flex h-9 items-center rounded-[10px] px-4 text-[13px] font-semibold text-black"
            onClick={() => window.location.reload()}
          >
            {t('errors.reload', 'Reload')}
          </button>
          <button type="button" className={PILL_BTN} onClick={() => reportProblem('ui crash')}>
            {t('errors.report', 'Report a problem')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** One page broke: the player, the queue and the way to other pages stay. */
export function PageCrash({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <Nothing
        icon={<AlertCircle size={40} />}
        title={t('common.pageError')}
        desc={t('errors.pageBody')}
      >
        <Button kind="main" className="px-5" onClick={onRetry}>
          {t('common.retry')}
        </Button>
        <Button className="px-5" onClick={() => reportProblem('page crash')}>
          {t('errors.report')}
        </Button>
      </Nothing>
    </div>
  );
}

interface State {
  error: unknown;
  resetKey: unknown;
}

interface Props {
  children: ReactNode;
  /** What stands in the place of a part that broke; without it the whole window gives up. */
  instead?: (retry: () => void) => ReactNode;
  /** A change of it tries again. */
  resetKey?: unknown;
  onError?: () => void;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps({ resetKey }: Props, state: State): State | null {
    return resetKey === state.resetKey ? null : { error: null, resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[UI] Render failed:', error, info.componentStack);
    this.props.onError?.();
  }

  render() {
    if (!this.state.error) return this.props.children;
    return this.props.instead ? (
      this.props.instead(() => this.setState({ error: null }))
    ) : (
      <CrashScreen error={this.state.error} />
    );
  }
}
