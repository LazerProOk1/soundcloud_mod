import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CHARACTERS,
  LANG_CHOICES,
  useWaveTune,
  VibeTiles,
} from '../music/soundwave/wave-tune-fields';
import { Segmented } from '../ui/Segmented';
import { BlockedArtists } from './BlockedArtists';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';

/** The same choices as in the window on My Wave, so they are found here too. */
export const WaveSection = React.memo(function WaveSection() {
  const { t } = useTranslation();
  const tune = useWaveTune();
  return (
    <SettingsSection
      id="wave"
      title={t('nav.soundwave')}
      desc={t('settings.waveDesc')}
      stage={
        <div className="p-5">
          <VibeTiles vibe={tune.vibe} onChange={tune.setVibe} />
        </div>
      }
    >
      <SettingsGroup>
        <SettingRow title={t('waveTune.character')} desc={t(`waveTune.charDesc.${tune.character}`)}>
          <Segmented
            value={tune.character}
            options={CHARACTERS.map((id) => ({ id, label: t(`waveTune.char.${id}`) }))}
            onChange={tune.setCharacter}
          />
        </SettingRow>
        <SettingRow title={t('waveTune.language')}>
          <Segmented
            value={tune.lang}
            options={LANG_CHOICES.map((id) => ({ id, label: t(`waveTune.lang.${id}`) }))}
            onChange={tune.setLang}
          />
        </SettingRow>
        <SwitchRow
          title={t('waveTune.noVariants')}
          desc={t('waveTune.noVariantsDesc')}
          checked={tune.noVariants}
          onChange={tune.setNoVariants}
        />
        <SettingRow
          title={t('waveTune.source')}
          desc={t(tune.ytm ? 'waveTune.sourceYtmDesc' : 'waveTune.sourceScDesc')}
        >
          <Segmented
            value={tune.ytm ? 'ytm' : 'sc'}
            options={[
              { id: 'ytm', label: t('waveTune.sourceYtm') },
              { id: 'sc', label: t('waveTune.sourceSc') },
            ]}
            onChange={(id) => tune.setYtm(id === 'ytm')}
          />
        </SettingRow>
        <BlockedArtists />
      </SettingsGroup>
    </SettingsSection>
  );
});
