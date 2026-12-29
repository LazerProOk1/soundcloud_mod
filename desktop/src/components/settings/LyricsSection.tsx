import React from 'react';
import { useTranslation } from 'react-i18next';
import { type LyricsSize, useSettingsStore } from '../../stores/settings';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SettingsGroup, SettingsSection, SliderRow, SwitchRow } from './SettingsKit';
import { VoiceRows } from './VoiceRows';

/** Three lines sung over and over, the way the lyrics page draws them. */
function Stage() {
  const { t } = useTranslation();
  const { lyricsWordMode, lyricsSize, lyricsSoft } = useSettingsStore();
  const lines = t('settings.lyricsSample', { returnObjects: true }) as string[];
  return (
    <div
      aria-hidden="true"
      className="lyric-sample"
      data-size={lyricsSize}
      data-soft={lyricsSoft || undefined}
      data-words={lyricsWordMode || undefined}
    >
      {lines.map((line, i) => (
        <p key={line} style={{ '--line': i } as React.CSSProperties}>
          {line.split(' ').map((word, n) => (
            <React.Fragment key={word + String(n)}>
              <span style={{ '--word': n } as React.CSSProperties}>{word}</span>{' '}
            </React.Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}

const SIZES: LyricsSize[] = ['s', 'm', 'l'];

export const LyricsSection = React.memo(function LyricsSection() {
  const { t } = useTranslation();
  const s = useSettingsStore();
  return (
    <SettingsSection id="lyrics" title={t('settings.lyrics')} stage={<Stage />}>
      <SettingsGroup title={t('settings.lyricsGroupText')}>
        <SwitchRow
          title={t('settings.lyricsWords')}
          desc={t('settings.lyricsWordsDesc')}
          checked={s.lyricsWordMode}
          onChange={s.setLyricsWordMode}
        />
        <SwitchRow
          title={t('settings.lyricsFindWords')}
          desc={t('settings.lyricsFindWordsDesc')}
          checked={s.lyricsFindWords}
          onChange={s.setLyricsFindWords}
        />
        <VoiceRows />
        <SettingRow title={t('settings.lyricsSize')}>
          <Segmented
            value={s.lyricsSize}
            options={SIZES.map((id) => ({ id, label: t(`settings.lyricsSize_${id}`) }))}
            onChange={s.setLyricsSize}
          />
        </SettingRow>
        <SwitchRow
          title={t('settings.lyricsSoft')}
          desc={t('settings.lyricsSoftDesc')}
          checked={s.lyricsSoft}
          onChange={s.setLyricsSoft}
        />
      </SettingsGroup>
      <SettingsGroup title={t('settings.lyricsGroupAround')}>
        <SwitchRow
          title={t('settings.lyricsVisualizer')}
          desc={t('settings.lyricsVisualizerDesc')}
          checked={s.lyricsVisualizer}
          onChange={s.setLyricsVisualizer}
        />
        <SwitchRow
          title={t('track.videoBackground')}
          desc={t('settings.videoDesc')}
          checked={s.videoEnabled}
          onChange={s.setVideoEnabled}
        />
        {s.videoEnabled && (
          <SettingRow title={t('track.videoPlace')}>
            <Segmented
              value={s.videoPlace}
              options={[
                { id: 'background', label: t('track.videoPlaceBackground') },
                { id: 'cover', label: t('track.videoPlaceCover') },
              ]}
              onChange={s.setVideoPlace}
            />
          </SettingRow>
        )}
        {s.videoEnabled && s.videoPlace === 'background' && (
          <SliderRow
            title={t('track.videoDarkness')}
            value={s.videoDarkness}
            shown={`${s.videoDarkness}%`}
            min={20}
            max={90}
            onChange={s.setVideoDarkness}
          />
        )}
      </SettingsGroup>
    </SettingsSection>
  );
});
