import React from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_CROSSFADE_SECS, useSettingsStore } from '../../stores/settings';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SettingsGroup, SettingsSection, SliderRow, SwitchRow } from './SettingsKit';
import { TransitionStage } from './TransitionStage';

/** Track transitions: on or off, how they decide and how long they are. */
export const TransitionsSection = React.memo(function TransitionsSection() {
  const { t } = useTranslation();
  const s = useSettingsStore();
  const on = s.crossfadeDuration > 0;

  return (
    <SettingsSection
      id="transitions"
      title={t('transitions.title')}
      stage={<TransitionStage secs={s.crossfadeDuration} curve={s.crossfadeCurve} />}
    >
      <SettingsGroup title={t('transitions.groupEnd')}>
        <SwitchRow
          title={t('transitions.blend')}
          desc={on ? t('transitions.smoothDesc') : t('transitions.offDesc')}
          checked={on}
          onChange={(next) => s.setCrossfadeDuration(next ? DEFAULT_CROSSFADE_SECS : 0)}
        />
        {on && (
          <SwitchRow
            title={t('transitions.smart')}
            desc={t('transitions.smartDesc')}
            checked={s.crossfadeSmart}
            onChange={s.setCrossfadeSmart}
          />
        )}
        {on && (
          <SliderRow
            title={t('transitions.duration')}
            desc={t(
              s.crossfadeSmart ? 'transitions.durationSmartDesc' : 'transitions.durationDesc',
            )}
            value={s.crossfadeDuration}
            shown={`${s.crossfadeDuration} ${t('common.sec')}`}
            min={1}
            max={12}
            onChange={s.setCrossfadeDuration}
          />
        )}
        {on && (
          <SettingRow title={t('transitions.shape')} desc={t('transitions.shapeDesc')}>
            <Segmented
              value={s.crossfadeCurve}
              options={[
                { id: 'equal', label: t('transitions.equal') },
                { id: 'linear', label: t('transitions.linear') },
                { id: 'scurve', label: t('transitions.scurve') },
              ]}
              onChange={s.setCrossfadeCurve}
            />
          </SettingRow>
        )}
        {on && (
          <SwitchRow
            title={t('transitions.keepAlbums')}
            desc={t('transitions.keepAlbumsDesc')}
            checked={s.crossfadeKeepAlbums}
            onChange={s.setCrossfadeKeepAlbums}
          />
        )}
      </SettingsGroup>
      <SettingsGroup title={t('transitions.groupSkip')}>
        <SwitchRow
          title={t('transitions.onSkip')}
          desc={t('transitions.onSkipDesc')}
          checked={s.crossfadeOnSkip}
          onChange={s.setCrossfadeOnSkip}
        />
        <SwitchRow
          title={t('settings.skipSilence')}
          desc={t('settings.skipSilenceDesc')}
          checked={s.skipSilence}
          onChange={s.setSkipSilence}
        />
      </SettingsGroup>
    </SettingsSection>
  );
});
