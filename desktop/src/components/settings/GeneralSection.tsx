import { invoke } from '@tauri-apps/api/core';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { changeAppLanguage } from '../../i18n';
import { useAppStatusStore } from '../../stores/app-status';
import { type StartupPage, useSettingsStore } from '../../stores/settings';
import { Segmented } from '../ui/Segmented';
import { ProxyRows } from './ProxyRows';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
] as const;

const STARTUP_PAGES: Array<{ id: StartupPage; labelKey: string }> = [
  { id: 'home', labelKey: 'nav.soundwave' },
  { id: 'search', labelKey: 'nav.search' },
  { id: 'library', labelKey: 'nav.library' },
  { id: 'settings', labelKey: 'nav.settings' },
];

interface AutostartState {
  supported: boolean;
  enabled: boolean;
  minimized: boolean;
}

/** Launch at login and start hidden in the tray; read from and written to the system. */
function AutostartRows() {
  const { t } = useTranslation();
  const [state, setState] = useState<AutostartState | null>(null);
  useEffect(() => {
    void invoke<AutostartState>('autostart_get')
      .then(setState)
      .catch(() => {});
  }, []);
  if (!state?.supported) return null;

  const apply = (enabled: boolean, minimized: boolean) => {
    const prev = state;
    setState({ ...state, enabled, minimized });
    void invoke('autostart_set', { enabled, minimized }).catch((e) => {
      setState(prev);
      toast.error(String(e));
    });
  };
  return (
    <SettingsGroup title={t('settings.groupLogin')}>
      <SwitchRow
        title={t('settings.autostart')}
        desc={t('settings.autostartDesc')}
        checked={state.enabled}
        onChange={(on) => apply(on, state.minimized)}
      />
      {/* Only means something with autostart on: off and inactive until then. */}
      <SwitchRow
        title={t('settings.startMinimized')}
        desc={t('settings.startMinimizedDesc')}
        checked={state.enabled && state.minimized}
        disabled={!state.enabled}
        onChange={(on) => apply(true, on)}
      />
    </SettingsGroup>
  );
}

/** Language, the page the app opens on, offline mode, the proxy and launch at login. */
export const GeneralSection = React.memo(function GeneralSection() {
  const { t, i18n } = useTranslation();
  const startupPage = useSettingsStore((s) => s.startupPage);
  const setStartupPage = useSettingsStore((s) => s.setStartupPage);
  const offline = useAppStatusStore((s) => s.offlineBypass);
  const setOffline = (on: boolean) => {
    if (on) useAppStatusStore.getState().setOfflineBypass(true);
    // Back online: forget the offline flags so the next request decides.
    else useAppStatusStore.getState().resetConnectivity();
  };

  return (
    <SettingsSection id="general" title={t('settings.general')}>
      <SettingsGroup>
        <SettingRow title={t('settings.language')}>
          <Segmented
            value={i18n.language}
            options={LANGUAGES.map((lang) => ({ id: lang.code, label: lang.label }))}
            onChange={(code) => void changeAppLanguage(code)}
          />
        </SettingRow>
        <SettingRow title={t('settings.startup')} desc={t('settings.startupPageDesc')}>
          <Segmented
            value={startupPage}
            options={STARTUP_PAGES.map((page) => ({ id: page.id, label: t(page.labelKey) }))}
            onChange={setStartupPage}
          />
        </SettingRow>
        <SwitchRow
          title={t('settings.offlineMode')}
          desc={t('settings.offlineModeDesc')}
          checked={offline}
          onChange={setOffline}
        />
      </SettingsGroup>
      <SettingsGroup title={t('settings.proxy')}>
        <ProxyRows />
      </SettingsGroup>
      <AutostartRows />
    </SettingsSection>
  );
});
