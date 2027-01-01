import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { API_HOSTS, APP_VERSION, GITHUB_OWNER, GITHUB_REPO } from '../../lib/constants';
import { isHealthy, markHealthy } from '../../lib/host-health';
import { AlertCircle, ExternalLink, Loader2, MessageCircle, RefreshCw } from '../../lib/icons';
import { openExternalUrl } from '../../lib/open-external';
import { reportProblem, suggestIdea } from '../../lib/report';
import { checkForAppUpdate, type GithubRelease } from '../../lib/update-check';
import { UpdateChecker } from '../UpdateChecker';
import { Button } from '../ui/Button';
import { PILL_BTN } from '../ui/buttonClass';
import { SettingRow, SettingsGroup, SettingsSection } from './SettingsKit';

export const AboutSection = React.memo(function AboutSection() {
  const { t } = useTranslation();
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
      toast.error(t('settings.updateCheckFailed'));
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
      <SettingsSection
        id="about"
        title={t('settings.about')}
        stage={
          <div className="flex flex-wrap items-center gap-6 p-6">
            <img src="/app-icon.webp" alt="" width={104} height={104} className="shrink-0" />
            <div className="min-w-[180px] flex-1">
              <p className="text-[28px] font-bold leading-tight tracking-[-0.035em] text-white">
                SoundCloud Mod
              </p>
              <p className="mt-1.5 text-[14px] tabular-nums text-white/70">
                {t('settings.version', { version: APP_VERSION })}
              </p>
            </div>
            <Button
              kind="main"
              onClick={handleCheckUpdates}
              disabled={checking}
              icon={
                checking ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />
              }
              className="px-5"
            >
              {t('settings.checkUpdates')}
            </Button>
          </div>
        }
      >
        <SettingsGroup>
          <SettingRow title={t('settings.feedback')} desc={t('settings.feedbackDesc')} stacked>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => reportProblem(t('settings.about'))}
                className={PILL_BTN}
              >
                <AlertCircle size={16} />
                {t('settings.reportProblem')}
              </button>
              <button type="button" onClick={suggestIdea} className={PILL_BTN}>
                <MessageCircle size={16} />
                {t('settings.suggestIdea')}
              </button>
              <button
                type="button"
                onClick={() => openExternalUrl(releasesUrl)}
                className={PILL_BTN}
                title="GitHub Releases"
              >
                <ExternalLink size={16} />
                GitHub
              </button>
            </div>
          </SettingRow>

          <SettingRow
            title={t('settings.streamingStatus', 'Streaming endpoints')}
            desc={
              <span className="flex flex-wrap gap-x-5 gap-y-1">
                {API_HOSTS.map((url, i) => {
                  const healthy = isHealthy(url);
                  return (
                    <span key={url} className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${healthy ? 'bg-emerald-400' : 'bg-amber-400'}`}
                      />
                      {/* Numbered, not named: the hosts themselves aren't worth showing. */}
                      {t('settings.streamServer', { n: i + 1 })}
                      {!healthy && ` (${t('settings.hostCooldown', 'Cooldown')})`}
                    </span>
                  );
                })}
              </span>
            }
          >
            <button type="button" onClick={handleResetHosts} className={PILL_BTN}>
              {t('settings.reset')}
            </button>
          </SettingRow>
        </SettingsGroup>
        {Array.isArray(changelogItems) && changelogItems.length > 0 && (
          <SettingsGroup title={t('settings.whatsNewTitle', { version: APP_VERSION })}>
            <ul className="space-y-2 text-[14px] leading-relaxed text-white/75">
              {changelogItems.map((entry) => (
                <li key={entry} className="flex items-start gap-3">
                  <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-white/50" />
                  <span>{entry}</span>
                </li>
              ))}
            </ul>
          </SettingsGroup>
        )}
      </SettingsSection>

      {foundRelease && (
        <UpdateChecker release={foundRelease} onDismiss={() => setFoundRelease(null)} />
      )}
    </>
  );
});
