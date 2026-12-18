import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { API_HOSTS, APP_VERSION, GITHUB_OWNER, GITHUB_REPO } from '../../lib/constants';
import { isHealthy, markHealthy } from '../../lib/host-health';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Wifi,
} from '../../lib/icons';
import { openExternalUrl } from '../../lib/open-external';
import { reportProblem, suggestIdea } from '../../lib/report';
import { checkForAppUpdate, type GithubRelease } from '../../lib/update-check';
import { useCachedUrnsStore } from '../../stores/cached-urns';
import { UpdateChecker } from '../UpdateChecker';

// The API hosts tracks and pages come from, in order (the second is the fallback mirror).

export const AboutSection = React.memo(function AboutSection() {
  const { t } = useTranslation();
  const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  const cachedCount = useCachedUrnsStore((s) => s.urns.size);
  const [checking, setChecking] = useState(false);
  const [foundRelease, setFoundRelease] = useState<GithubRelease | null>(null);
  const [, setRefreshTick] = useState(0);

  const changelogItems = t('settings.whatsNewItems', {
    returnObjects: true,
    defaultValue: [],
  }) as string[];

  const handleCheckUpdates = useCallback(async () => {
    setChecking(true);
    try {
      const release = await checkForAppUpdate();
      if (release) {
        setFoundRelease(release);
      } else {
        toast.success(t('settings.upToDate', { version: APP_VERSION }));
      }
    } catch {
      toast.error(t('common.error'));
    } finally {
      setChecking(false);
    }
  }, [t]);

  const handleResetHosts = useCallback(() => {
    for (const url of API_HOSTS) markHealthy(url);
    setRefreshTick((n) => n + 1);
    toast.success(t('settings.hostsReset', 'Streaming host health reset'));
  }, [t]);

  const releasesUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

  return (
    <>
      <section
        id="settings-about"
        data-settings-id="about"
        aria-labelledby="settings-about-title"
        className="settings-section space-y-6 scroll-mt-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="settings-about-title">SoundCloud Mod</h2>
              <span className="bar-control rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white/70">
                v{APP_VERSION}
              </span>
            </div>
            <p className="workspace-settings-description mt-1 text-[13px]">
              {isTauri
                ? t('settings.envDesktop', 'Tauri Native Desktop')
                : t('settings.envBrowser', 'Web Preview Mode')}
              {cachedCount > 0
                ? ` · ${t('settings.cachedTracksCount', { count: cachedCount })}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckUpdates}
              disabled={checking}
              className="press flex h-9 shrink-0 items-center whitespace-nowrap gap-2 rounded-full ui-primary px-4 text-[13px] font-semibold text-black disabled:opacity-60 cursor-pointer"
            >
              {checking ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              {t('settings.checkUpdates', 'Check for updates')}
            </button>
            <button
              type="button"
              onClick={() => openExternalUrl(releasesUrl)}
              className="press flex h-9 shrink-0 items-center whitespace-nowrap gap-2 rounded-full bar-control px-4 text-[13px] font-semibold text-white/80 hover:text-white cursor-pointer"
              title="GitHub Releases"
            >
              <ExternalLink size={14} />
              GitHub
            </button>
            <button
              type="button"
              onClick={() => reportProblem(t('settings.about'))}
              className="press flex h-9 shrink-0 items-center whitespace-nowrap gap-2 rounded-full bar-control px-4 text-[13px] font-semibold text-white/80 hover:text-white cursor-pointer"
            >
              <AlertCircle size={14} />
              {t('settings.reportProblem')}
            </button>
            <button
              type="button"
              onClick={suggestIdea}
              className="press flex h-9 shrink-0 items-center whitespace-nowrap gap-2 rounded-full bar-control px-4 text-[13px] font-semibold text-white/80 hover:text-white cursor-pointer"
            >
              <MessageCircle size={14} />
              {t('settings.suggestIdea')}
            </button>
          </div>
        </div>

        {/* Streaming host status */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-[14px] font-medium">
              <Wifi size={14} />
              {t('settings.streamingStatus')}
            </h3>
            <button type="button" onClick={handleResetHosts} className="workspace-action">
              {t('settings.reset')}
            </button>
          </div>
          <p className="workspace-settings-description text-[13px]">
            {t('settings.hostStatusHelp')}
          </p>
          <ul className="workspace-host-list">
            {API_HOSTS.map((url, i) => {
              const paused = !isHealthy(url);
              return (
                <li key={url} className="workspace-host-row">
                  <p className="min-w-0 truncate text-[13px] font-semibold text-white/85">
                    {/* Numbered, not named: the hosts themselves aren't worth showing. */}
                    {t('settings.streamServer', { n: i + 1 })}
                  </p>
                  <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-white/60">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${paused ? 'bg-amber-400' : 'bg-white/35'}`}
                    />
                    {paused ? t('settings.hostCooldown') : t('settings.hostHealthy')}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* What's new */}
        {Array.isArray(changelogItems) && changelogItems.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-[13px] font-medium text-white/50">
              {t('settings.whatsNewTitle', { version: APP_VERSION })}
            </p>
            <ul className="space-y-2 text-[13px] text-white/70">
              {changelogItems.map((entry, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-white/40" />
                  <span>{entry}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {foundRelease && (
        <UpdateChecker release={foundRelease} onDismiss={() => setFoundRelease(null)} />
      )}
    </>
  );
});
