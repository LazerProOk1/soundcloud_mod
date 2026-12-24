import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../lib/formatters';
import { Check, RefreshCw } from '../../lib/icons';
import { encodeQrPayload } from '../../lib/qr-link';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { Skeleton } from '../ui/Skeleton';
import { QrCode } from './QrCode';
import { useQrLink } from './useQrLink';

interface QrLinkSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'pull' | 'push';
  onSuccess?: (sessionId: string) => void;
}

const SIZE = 220;

export const QrLinkSheet = React.memo(function QrLinkSheet({
  open,
  onOpenChange,
  mode,
  onSuccess,
}: QrLinkSheetProps) {
  const { t } = useTranslation();
  const { state, start, reset } = useQrLink(mode, onSuccess);
  const [now, setNow] = useState(Date.now());
  // The server only says when the code ends; the line around it needs the whole time too.
  const [whole, setWhole] = useState(1);

  // Auto-start when opened, reset when closed.
  useEffect(() => {
    if (open) start();
    else reset();
  }, [open, start, reset]);

  useEffect(() => {
    if (state.status !== 'pending') return;
    setNow(Date.now());
    if (state.expiresAt) setWhole(Math.max(1, state.expiresAt.getTime() - Date.now()));
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state.status, state.expiresAt]);

  const leftMs = state.expiresAt ? Math.max(0, state.expiresAt.getTime() - now) : 0;
  const steps = t(`qrLink.${mode}Steps`, { returnObjects: true }) as string[];
  const failed = state.status === 'failed' || state.status === 'expired';

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(`qrLink.${mode}Title`)}
      desc={t(`qrLink.${mode}Subtitle`)}
      width={640}
    >
      {state.status === 'claimed' ? (
        <div role="status" className="flex flex-col items-center gap-5 py-10">
          <span className="qr-done flex h-20 w-20 items-center justify-center rounded-full bg-white text-black">
            <Check size={36} />
          </span>
          <p className="text-[18px] font-semibold text-white">{t(`qrLink.${mode}Success`)}</p>
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center gap-5 py-10 text-center">
          <p className="max-w-[340px] text-[15px] leading-relaxed text-white/75">
            {t(state.status === 'expired' ? 'qrLink.expired' : 'qrLink.failed')}
          </p>
          <Button
            kind="main"
            className="px-5"
            icon={<RefreshCw size={17} />}
            onClick={() => start()}
          >
            {t('qrLink.retry')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-x-9 gap-y-7">
          {state.status === 'pending' && state.claimToken ? (
            <QrCode
              payload={encodeQrPayload(state.claimToken, mode)}
              size={SIZE}
              left={leftMs / whole}
            />
          ) : (
            <Skeleton className="qr-blank m-3 h-[248px] w-[248px]" />
          )}
          <div className="min-w-[220px] flex-1">
            <ol className="space-y-4">
              {steps.map((step, i) => (
                <li key={step} className="flex gap-3.5 text-[15px] leading-snug text-white/90">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/12 text-[13px] font-semibold tabular-nums text-white">
                    {i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-7 text-[13px] tabular-nums text-white/65">
              {state.status === 'pending'
                ? t('qrLink.expiresIn', { time: formatTime(leftMs / 1000) })
                : t(state.busy ? 'qrLink.busy' : 'qrLink.preparing')}
            </p>
          </div>
        </div>
      )}
    </Sheet>
  );
});
