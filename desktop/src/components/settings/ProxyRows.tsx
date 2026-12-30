import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ProxyKind, proxyUrl, readProxyAddress, readProxyPort } from '../../lib/proxy';
import { proxyAnswers } from '../../lib/proxy-setup';
import { useAppStatusStore } from '../../stores/app-status';
import { useSettingsStore } from '../../stores/settings';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SwitchRow } from './SettingsKit';

const KINDS: { id: ProxyKind; label: string }[] = [
  { id: 'socks5', label: 'SOCKS5' },
  { id: 'socks4', label: 'SOCKS4' },
  { id: 'http', label: 'HTTPS' },
];

/** A field that is taken when it is left, not on every key; what cannot be read is not taken. */
function FieldRow({
  title,
  desc,
  error,
  value,
  onTake,
  className,
}: {
  title: string;
  desc?: string;
  /** Said when the text makes no sense. */
  error: string;
  value: string;
  /** False when the text makes no sense. */
  onTake: (text: string) => boolean;
  className: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  // A port that came with a pasted address takes the place of what was typed here.
  const [known, setKnown] = useState(value);
  if (known !== value) {
    setKnown(value);
    setTyped(null);
    setWrong(false);
  }
  const take = () => {
    if (typed === null) return;
    const taken = onTake(typed);
    setWrong(!taken);
    if (taken) setTyped(null);
  };
  return (
    <SettingRow
      title={title}
      desc={
        wrong ? (
          <span role="alert" className="text-red-300">
            {error}
          </span>
        ) : (
          desc
        )
      }
    >
      <input
        value={typed ?? value}
        onChange={(e) => {
          setTyped(e.target.value);
          setWrong(false);
        }}
        onBlur={take}
        onKeyDown={(e) => e.key === 'Enter' && take()}
        aria-label={title}
        aria-invalid={wrong}
        spellCheck={false}
        autoComplete="off"
        className={`h-10 rounded-[12px] bar-control px-3.5 text-[14px] tabular-nums text-white ${className}`}
      />
    </SettingRow>
  );
}

/** The proxy of the listener. Stands in the settings and on the sign-in page. */
export function ProxyRows() {
  const { t } = useTranslation();
  const proxy = useSettingsStore((s) => s.proxy);
  const setProxy = useSettingsStore((s) => s.setProxy);
  const offline = useAppStatusStore((s) => s.offlineBypass);
  const url = proxyUrl(proxy);
  const asks = !!url && !offline;
  const { data: answers, isFetching } = useQuery({
    queryKey: ['proxy-answers', url],
    queryFn: proxyAnswers,
    enabled: asks,
    staleTime: 0,
    retry: false,
  });
  const state = isFetching ? 'checking' : answers ? 'works' : 'silent';

  return (
    <>
      <SwitchRow
        title={t('settings.proxyUse')}
        desc={
          <span role="status">{t(asks ? `settings.proxy_${state}` : 'settings.proxyDesc')}</span>
        }
        checked={proxy.on}
        onChange={(on) => setProxy({ on })}
      />
      <FieldRow
        title={t('settings.proxyHost')}
        desc={t('settings.proxyHostDesc')}
        error={t('settings.proxyHostWrong')}
        value={proxy.host}
        onTake={(text) => {
          const read = readProxyAddress(text);
          if (read) setProxy(read);
          return !!read;
        }}
        className="w-[200px]"
      />
      <FieldRow
        title={t('settings.proxyPort')}
        error={t('settings.proxyPortWrong')}
        value={String(proxy.port)}
        onTake={(text) => {
          const port = readProxyPort(text);
          if (port) setProxy({ port });
          return !!port;
        }}
        className="w-[96px]"
      />
      <SettingRow title={t('settings.proxyKind')}>
        <Segmented value={proxy.kind} options={KINDS} onChange={(kind) => setProxy({ kind })} />
      </SettingRow>
    </>
  );
}
