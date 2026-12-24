import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Compass, Headphones, Moon, Sparkles, Zap } from '../../../lib/icons';
import { WAVE_VIBES, type WaveVibeId } from '../../../lib/wave-vibes';
import { useSettingsStore } from '../../../stores/settings';
import './vibe-tiles.css';

export const VIBE_ICON: Record<WaveVibeId, React.ReactNode> = {
  all: <Sparkles size={20} />,
  focus: <Headphones size={20} />,
  energy: <Zap size={20} />,
  chill: <Compass size={20} />,
  night: <Moon size={20} />,
  workout: <Activity size={20} />,
};

/** "Character" is a friendlier view of mode + hide-liked. */
export type Character = 'familiar' | 'unfamiliar' | 'diverse';
export const CHARACTERS: Character[] = ['familiar', 'unfamiliar', 'diverse'];

export type LangChoice = 'any' | 'ru' | 'foreign';
export const LANG_CHOICES: LangChoice[] = ['any', 'ru', 'foreign'];

/** Languages that count as "foreign" for the quick choice. */
const FOREIGN = ['en', 'es', 'de', 'fr', 'it', 'pt', 'ja', 'ko', 'pl'];

function langChoice(langs: string[]): LangChoice {
  if (langs.length === 1 && langs[0] === 'ru') return 'ru';
  return langs.length > 0 && !langs.includes('ru') ? 'foreign' : 'any';
}

/** The tuning of the wave in the words people choose it by. */
export function useWaveTune() {
  const s = useSettingsStore();
  const character: Character =
    s.soundwaveMode === 'diverse' ? 'diverse' : s.soundwaveHideLiked ? 'unfamiliar' : 'familiar';
  const setCharacter = (c: Character) => {
    s.setSoundwaveMode(c === 'diverse' ? 'diverse' : 'similar');
    s.setSoundwaveHideLiked(c !== 'familiar');
  };
  const setLang = (c: LangChoice) =>
    s.setSoundwaveLanguages(c === 'any' ? [] : c === 'ru' ? ['ru'] : FOREIGN);
  return {
    character,
    setCharacter,
    vibe: s.soundwaveVibe,
    setVibe: s.setSoundwaveVibe,
    lang: langChoice(s.soundwaveLanguages),
    setLang,
    noVariants: s.soundwaveHideVariants,
    setNoVariants: s.setSoundwaveHideVariants,
    ytm: s.soundwaveYtm,
    setYtm: s.setSoundwaveYtm,
    reset: () => {
      setCharacter('unfamiliar');
      s.setSoundwaveHideVariants(true);
      s.setSoundwaveVibe('all');
      setLang('any');
    },
  };
}

/** The moods as tiles, each lit in its own light. */
export function VibeTiles({
  vibe,
  onChange,
}: {
  vibe: WaveVibeId;
  onChange: (vibe: WaveVibeId) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="vibe-tiles" role="radiogroup" aria-label={t('waveTune.mood')}>
      {WAVE_VIBES.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={vibe === v.id}
          data-vibe={v.id}
          onClick={() => onChange(v.id)}
          className="vibe-tile"
        >
          {VIBE_ICON[v.id]}
          <span>{t(`soundwave.vibes.${v.id}`)}</span>
        </button>
      ))}
    </div>
  );
}
