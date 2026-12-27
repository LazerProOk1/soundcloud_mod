import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cleanPermalink } from '../../lib/permalink';
import { IceIcon } from './IceIcon';
import { useBurst } from './useBurst';

const COPIED_MS = 1600;

/** The size of the icon is that of its neighbours: large ones in the head of a page, or small ones. */
const SIZE = { round: 22, quiet: 18 };

/** "Copy link" icon (link without utm tags). Hidden when there is no link. */
export const CopyIconAction = React.memo(function CopyIconAction({
  url,
  variant,
}: {
  url: string | undefined;
  variant: keyof typeof SIZE;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useBurst(button, copied);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(setCopied, COPIED_MS, false);
    return () => clearTimeout(timer);
  }, [copied]);

  if (!url) return null;

  const label = copied ? t('auth.copied') : t('auth.copyLink');
  return (
    <button
      ref={button}
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(cleanPermalink(url)).then(() => setCopied(true));
      }}
      title={label}
      aria-label={label}
      className={`ui-icon flex h-10 w-10 items-center justify-center rounded-full cursor-pointer ${
        copied ? 'text-white' : 'text-white/60 hover:text-white'
      }`}
    >
      <IceIcon name={copied ? 'check' : 'link'} size={SIZE[variant]} />
    </button>
  );
});
