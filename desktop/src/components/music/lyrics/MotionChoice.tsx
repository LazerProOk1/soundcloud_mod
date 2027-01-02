import { useTranslation } from 'react-i18next';
import { LYRIC_MOTIONS } from '../../../lib/lyric-motion';
import { useSettingsStore } from '../../../stores/settings';
import { Segmented } from '../../ui/Segmented';

/** The way the lyrics move, in the settings and next to the lyrics themselves. */
export function MotionChoice() {
  const { t } = useTranslation();
  const motion = useSettingsStore((s) => s.lyricsMotion);
  const setMotion = useSettingsStore((s) => s.setLyricsMotion);
  return (
    <Segmented
      value={motion}
      options={LYRIC_MOTIONS.map((id) => ({ id, label: t(`settings.lyricsMotion_${id}`) }))}
      onChange={setMotion}
    />
  );
}
