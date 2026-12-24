import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { proxiedAssetUrl } from '../lib/asset-url';
import { APP_VERSION } from '../lib/constants';
import { ExternalLink, Loader2 } from '../lib/icons';
import { openExternalUrl } from '../lib/open-external';
import {
  canSelfUpdate,
  type GithubRelease,
  installAppUpdate,
  stripLeadingV,
} from '../lib/update-check';
import { Button } from './ui/Button';
import { Sheet } from './ui/Sheet';

const IMAGE = /!\[[^\]]*\]\(([^)]+)\)/;
/** Shown when a release has no picture of its own (patch releases). */
const DEFAULT_BANNER =
  'https://raw.githubusercontent.com/LazerProOk1/soundcloud_mod/main/docs/banner.webp';

/** **bold** and [links](url) inside one line of release notes. */
function inline(text: string, key: string) {
  const parts: React.ReactNode[] = [];
  const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null = pattern.exec(text);
  while (m !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const [, bold, label, url] = m;
    if (bold) {
      parts.push(
        <strong key={`${key}-${m.index}`} className="font-semibold text-white">
          {bold}
        </strong>,
      );
    } else {
      parts.push(
        <button
          key={`${key}-${m.index}`}
          type="button"
          onClick={() => openExternalUrl(url)}
          className="inline text-accent hover:underline cursor-pointer"
        >
          {label}
        </button>,
      );
    }
    last = pattern.lastIndex;
    m = pattern.exec(text);
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * The release body is written for the GitHub page. In the app only "what's new" matters: the
 * banner becomes the header picture, the title is the dialog's own, and the commit list and the
 * "which file to download" section are dropped.
 */
function parseNotes(body: string) {
  const banner = body.match(IMAGE)?.[1] ?? DEFAULT_BANNER;
  const cut = body.search(/<details|^###\s+(Какой файл скачать|Which file)/im);
  const lines = (cut >= 0 ? body.slice(0, cut) : body)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !IMAGE.test(l) && !/^#\s|^##\s/.test(l));
  return { banner, lines };
}

export function UpdateChecker({
  release,
  onDismiss,
}: {
  release: GithubRelease;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { banner, lines } = useMemo(() => parseNotes(release.body ?? ''), [release.body]);
  const [selfUpdate, setSelfUpdate] = useState(false);
  // null = idle, otherwise download progress 0..1.
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    void canSelfUpdate().then(setSelfUpdate);
  }, []);

  const install = async () => {
    setProgress(0);
    try {
      if (!(await installAppUpdate(setProgress))) openExternalUrl(release.html_url);
    } catch (e) {
      console.error('[update]', e);
      toast.error(t('update.installFailed'));
      openExternalUrl(release.html_url);
    } finally {
      setProgress(null);
    }
  };

  const version = stripLeadingV(release.tag_name);

  const busy = progress !== null;
  const percent = Math.round((progress ?? 0) * 100);

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !busy && onDismiss()}
      title={t('update.title', { version })}
      desc={t('update.current', { version: stripLeadingV(APP_VERSION) })}
      width={580}
      footer={
        <>
          <Button kind="quiet" className="-ml-3 px-3" disabled={busy} onClick={onDismiss}>
            {t('update.later')}
          </Button>
          <Button
            kind="main"
            className="min-w-[190px] px-6"
            disabled={busy}
            icon={
              busy ? (
                <Loader2 size={17} className="animate-spin" />
              ) : selfUpdate ? undefined : (
                <ExternalLink size={16} />
              )
            }
            onClick={() => (selfUpdate ? void install() : openExternalUrl(release.html_url))}
          >
            {busy
              ? t('update.installing', { percent })
              : t(selfUpdate ? 'update.install' : 'update.download')}
          </Button>
        </>
      }
    >
      {busy && (
        <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-white/[0.14]">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {banner && (
        <img
          src={proxiedAssetUrl(banner) ?? banner}
          alt=""
          decoding="async"
          className="mb-5 aspect-[2/1] w-full rounded-[18px] object-cover"
        />
      )}
      <div className="space-y-2 text-[15px] leading-relaxed text-white/80">
        {lines.map((line, i) =>
          line.startsWith('### ') ? (
            <h3 key={i} className="pt-3 text-[17px] font-semibold text-white">
              {line.slice(4)}
            </h3>
          ) : line.startsWith('- ') || line.startsWith('* ') ? (
            <p key={i} className="relative pl-5">
              <span className="absolute top-[0.62em] left-0.5 h-1.5 w-1.5 rounded-full bg-accent" />
              {inline(line.slice(2), `l${i}`)}
            </p>
          ) : (
            <p key={i}>{inline(line, `p${i}`)}</p>
          ),
        )}
      </div>
    </Sheet>
  );
}
