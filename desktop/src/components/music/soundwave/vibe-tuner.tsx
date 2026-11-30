import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Compass, Headphones, Moon, Sparkles, Zap } from '../../../lib/icons';
import { WAVE_VIBES, type WaveVibeId } from '../../../lib/wave-vibes';
import { useHorizontalWheel } from '../../ui/useHorizontalWheel';

const VIBE_ICON: Record<WaveVibeId, React.ReactNode> = {
  all: <Sparkles size={13} />,
  focus: <Headphones size={13} />,
  energy: <Zap size={13} />,
  chill: <Compass size={13} />,
  night: <Moon size={13} />,
  workout: <Activity size={13} />,
};

interface VibeTunerProps {
  vibe: WaveVibeId;
  onVibeChange: (vibe: WaveVibeId) => void;
}

/**
 * Mood chips in one row that scrolls sideways instead of wrapping onto a second line. The wave's
 * character (familiar / discovery) lives in the tune dialog.
 */
export const VibeTuner = React.memo(function VibeTuner({ vibe, onVibeChange }: VibeTunerProps) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);
  useHorizontalWheel(rowRef);

  return (
    <div
      ref={rowRef}
      className="scrollbar-hide -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5"
    >
      {WAVE_VIBES.map((item) => {
        const active = vibe === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onVibeChange(item.id)}
            aria-pressed={active}
            data-vibe-active={active}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors duration-200 cursor-pointer select-none ${
              active ? 'ui-primary' : 'bar-control text-white/75 hover:text-white'
            }`}
          >
            <span className="shrink-0" style={{ color: active ? '#000' : item.tint }}>
              {VIBE_ICON[item.id]}
            </span>
            <span>{t(`soundwave.vibes.${item.id}`)}</span>
          </button>
        );
      })}
    </div>
  );
});
