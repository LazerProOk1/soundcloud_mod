import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, LinkIcon } from '../../lib/icons';
import { cleanPermalink } from '../../lib/permalink';
import { Button } from './Button';

export function CopyLinkButton({ url }: { url: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      className="px-4"
      icon={copied ? <Check size={17} /> : <LinkIcon size={17} />}
      onClick={() => {
        navigator.clipboard.writeText(cleanPermalink(url));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {t(copied ? 'auth.copied' : 'auth.copyLink')}
    </Button>
  );
}
