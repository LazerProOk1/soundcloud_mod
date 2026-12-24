import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, getDuration } from '../../lib/audio';
import { discordChoice } from '../../lib/discord';
import { type DiscordRpcMode, type DiscordRpcStatus, discordCard } from '../../lib/discord-card';
import { art, formatTime } from '../../lib/formatters';
import { getArtistDisplay, getDisplayTitle } from '../../lib/track-display';
import { useAuthStore } from '../../stores/auth';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { Avatar } from '../ui/Avatar';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';

const MODES: DiscordRpcMode[] = ['track', 'artist', 'activity'];
const STATUSES: DiscordRpcStatus[] = ['artist', 'track', 'app'];
const APP = 'SoundCloud';

function Clock() {
  const [now, setNow] = useState(getCurrentTime);
  useEffect(() => {
    const timer = setInterval(() => setNow(getCurrentTime()), 1000);
    return () => clearInterval(timer);
  }, []);
  const total = getDuration();
  const part = total > 0 ? Math.min(1, now / total) : 0;
  return (
    <span className="mt-1.5 flex items-center gap-2 text-[11px] tabular-nums text-white/70">
      {formatTime(Math.min(now, total))}
      <span className="relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-white"
          style={{ width: `${part * 100}%` }}
        />
      </span>
      {formatTime(total)}
    </span>
  );
}

/** The profile card and the line in the member list, the way friends see them in Discord. */
function Preview() {
  const { t } = useTranslation();
  const settings = useSettingsStore();
  const track = usePlayerStore((s) => s.currentTrack);
  const playing = usePlayerStore((s) => s.isPlaying) || !track;
  const user = useAuthStore((s) => s.user);
  const name = user?.username || t('settings.discordYou');
  const sample = {
    title: track ? getDisplayTitle(track) : t('settings.discordSampleTitle'),
    artist: track ? getArtistDisplay(track).primary : t('settings.discordSampleArtist'),
    cover: art(track?.artwork_url, 't200x200'),
    url: track?.permalink_url ?? 'https://soundcloud.com',
  };
  const card = settings.discordRpcEnabled
    ? discordCard(sample, playing, discordChoice(settings), t('settings.discordPaused'))
    : null;
  const listening =
    card && { app: APP, artist: card.state || card.details, track: card.details }[card.status];

  return (
    <div className="grid gap-5 p-6 @xl:grid-cols-[minmax(0,1fr)_220px]">
      <div className="discord-card">
        <div className="flex items-center gap-3">
          <Avatar src={user?.avatar_url} alt="" name={user?.username} size={44} />
          <span className="truncate text-[16px] font-semibold text-white">{name}</span>
        </div>
        {card ? (
          <div className="discord-box">
            <p className="text-[12px] font-semibold text-white/80">
              {t('settings.discordListening', { name: APP })}
            </p>
            <div className="mt-2.5 flex items-center gap-3">
              <span className="discord-cover">{card.cover && <img src={card.cover} alt="" />}</span>
              <span className="min-w-0 flex-1 text-[13px] leading-[1.35] text-white/80">
                {card.details && (
                  <span className="block truncate font-semibold text-white">{card.details}</span>
                )}
                {card.state && <span className="block truncate">{card.state}</span>}
                {card.time && <Clock />}
              </span>
            </div>
            {card.button && <span className="discord-button">{t('settings.discordListenOn')}</span>}
          </div>
        ) : (
          <p className="discord-box text-[13px] text-white/70">
            {t(
              settings.discordRpcEnabled ? 'settings.discordNothing' : 'settings.discordNothingOff',
            )}
          </p>
        )}
      </div>
      <div className="min-w-0 self-center">
        <p className="mb-2.5 text-[13px] text-white/65">{t('settings.discordInList')}</p>
        <div className="flex items-center gap-2.5">
          <Avatar src={user?.avatar_url} alt="" name={user?.username} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium text-white">{name}</span>
            {listening && (
              <span className="block truncate text-[12px] text-white/65">
                {t('settings.discordListening', { name: listening })}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export const DiscordSection = React.memo(function DiscordSection() {
  const { t } = useTranslation();
  const s = useSettingsStore();
  return (
    <SettingsSection
      id="discord"
      title="Discord"
      desc={t('settings.discordRpcDesc')}
      stage={<Preview />}
    >
      <SettingsGroup>
        <SwitchRow
          title={t('settings.discordRpc')}
          desc={t('settings.discordShowDesc')}
          checked={s.discordRpcEnabled}
          onChange={s.setDiscordRpcEnabled}
        />
      </SettingsGroup>
      {s.discordRpcEnabled && (
        <SettingsGroup title={t('settings.discordGroupCard')}>
          <SettingRow title={t('settings.discordRpcMode')} desc={t('settings.discordModeDesc')}>
            <Segmented
              value={s.discordRpcMode}
              options={MODES.map((id) => ({ id, label: t(`settings.discordMode_${id}`) }))}
              onChange={s.setDiscordRpcMode}
            />
          </SettingRow>
          {s.discordRpcMode !== 'activity' && (
            <SettingRow title={t('settings.discordStatus')} desc={t('settings.discordStatusDesc')}>
              <Segmented
                value={s.discordRpcStatus}
                options={STATUSES.filter(
                  (id) => id !== 'track' || s.discordRpcMode === 'track',
                ).map((id) => ({ id, label: t(`settings.discordStatus_${id}`) }))}
                onChange={s.setDiscordRpcStatus}
              />
            </SettingRow>
          )}
          <SwitchRow
            title={t('settings.discordCover')}
            checked={s.discordRpcCover}
            onChange={s.setDiscordRpcCover}
          />
          <SwitchRow
            title={t('settings.discordTime')}
            desc={t('settings.discordTimeDesc')}
            checked={s.discordRpcTime}
            onChange={s.setDiscordRpcTime}
          />
          <SwitchRow
            title={t('settings.discordRpcButton')}
            desc={t('settings.discordRpcButtonDesc')}
            checked={s.discordRpcShowButton}
            onChange={s.setDiscordRpcShowButton}
          />
          <SwitchRow
            title={t('settings.discordHidePaused')}
            desc={t('settings.discordHidePausedDesc')}
            checked={s.discordRpcHidePaused}
            onChange={s.setDiscordRpcHidePaused}
          />
        </SettingsGroup>
      )}
    </SettingsSection>
  );
});
