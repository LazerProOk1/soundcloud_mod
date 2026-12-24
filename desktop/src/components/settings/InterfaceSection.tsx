import React from 'react';
import { useTranslation } from 'react-i18next';
import { MINI_MODES } from '../../lib/window';
import { useMiniPlayerStore } from '../../stores/mini-player';
import { useSettingsStore } from '../../stores/settings';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';

export const InterfaceSection = React.memo(function InterfaceSection() {
  const { t } = useTranslation();
  const s = useSettingsStore();
  const mode = useMiniPlayerStore((m) => m.mode);
  const choose = useMiniPlayerStore((m) => m.choose);
  const enter = useMiniPlayerStore((m) => m.enter);
  return (
    <SettingsSection id="interface" title={t('settings.interface')}>
      <SettingsGroup title={t('settings.groupWindow')}>
        <SwitchRow
          title={t('settings.nowPlayingPanel')}
          desc={t('settings.nowPlayingPanelDesc')}
          checked={s.nowPlayingPanel}
          onChange={s.setNowPlayingPanel}
        />
        <SwitchRow
          title={t('settings.sidebarLikedPlaylists')}
          desc={t('settings.sidebarLikedPlaylistsDesc')}
          checked={s.sidebarLikedPlaylists}
          onChange={s.setSidebarLikedPlaylists}
        />
      </SettingsGroup>
      <SettingsGroup title={t('settings.groupMini')}>
        <SettingRow title={t('settings.miniView')} desc={t('settings.miniViewDesc')}>
          <Segmented
            value={mode}
            options={MINI_MODES.map((id) => ({ id, label: t(`settings.miniView_${id}`) }))}
            onChange={choose}
          />
        </SettingRow>
        <SwitchRow
          title={t('settings.miniOnTop')}
          desc={t('settings.miniOnTopDesc')}
          checked={s.miniOnTop}
          onChange={s.setMiniOnTop}
        />
        <SettingRow title={t('settings.miniOpen')} desc={t('settings.miniOpenDesc')}>
          <Button className="px-4" onClick={() => void enter()}>
            {t('settings.miniOpenDo')}
          </Button>
        </SettingRow>
      </SettingsGroup>
    </SettingsSection>
  );
});
