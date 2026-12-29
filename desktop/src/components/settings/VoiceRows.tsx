import { useTranslation } from 'react-i18next';
import { Download, Trash2 } from '../../lib/icons';
import { installVoice, removeVoice, useVoiceFiles } from '../../lib/voice-files';
import { useSettingsStore } from '../../stores/settings';
import { PILL_BTN } from '../ui/buttonClass';
import { SettingRow, SwitchRow } from './SettingsKit';

/** The switch of the model that hears the voice; under it, how the model gets here and leaves. */
export function VoiceRows() {
  const { t } = useTranslation();
  const on = useSettingsStore((s) => s.voiceLyrics);
  const setOn = useSettingsStore((s) => s.setVoiceLyrics);
  const files = useVoiceFiles();
  if (!files || files.state === 'unsupported') return null;
  const { state, reason } = files;
  const percent = `${Math.round(files.progress * 100)}%`;
  const turn = (next: boolean) => {
    setOn(next);
    if (next) void installVoice();
    else if (state !== 'ready') void removeVoice();
  };
  const remove = () => {
    setOn(false);
    void removeVoice();
  };
  return (
    <>
      <SwitchRow
        title={t('settings.voiceLyrics')}
        desc={t('settings.voiceLyricsDesc')}
        checked={on}
        onChange={turn}
      />
      {state === 'loading' && (
        <SettingRow title={t('settings.voiceLoading')} value={percent} stacked>
          <div
            role="progressbar"
            aria-label={t('settings.voiceLoading')}
            aria-valuenow={Math.round(files.progress * 100)}
            className="h-1 overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full rounded-full bg-white transition-[width] duration-300"
              style={{ width: percent }}
            />
          </div>
        </SettingRow>
      )}
      {state === 'ready' && (
        <SettingRow title={t('settings.voiceModel')} desc={t('settings.voiceModelReady')}>
          <button type="button" onClick={remove} className={PILL_BTN}>
            <Trash2 size={12} />
            {t('settings.voiceModelDelete')}
          </button>
        </SettingRow>
      )}
      {on && (state === 'none' || state === 'failed') && (
        <SettingRow
          title={t('settings.voiceModel')}
          desc={t(`settings.voiceModelMissing_${reason ?? 'none'}`)}
        >
          <button type="button" onClick={() => void installVoice()} className={PILL_BTN}>
            <Download size={12} />
            {t('settings.voiceModelGet')}
          </button>
        </SettingRow>
      )}
    </>
  );
}
