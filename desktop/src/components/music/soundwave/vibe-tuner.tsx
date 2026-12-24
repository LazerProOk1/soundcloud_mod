import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { WAVE_VIBES, type WaveVibeId } from '../../../lib/wave-vibes';
import { useHighlight } from '../../ui/useHighlight';

/** Moods of the wave in one line; the plate glides to the chosen one. */
export const VibeTuner = React.memo(function VibeTuner({
  vibe,
  onVibeChange,
}: {
  vibe: WaveVibeId;
  onVibeChange: (vibe: WaveVibeId) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useHighlight(ref);
  return (
    <div className="-ml-2 overflow-x-auto scrollbar-hide [mask-image:linear-gradient(90deg,#000_calc(100%-22px),transparent)]">
      <div ref={ref} className="flex w-max items-center pr-5">
        {WAVE_VIBES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onVibeChange(item.id)}
            aria-pressed={vibe === item.id}
            className={`h-8 px-2 text-[13px] font-medium whitespace-nowrap min-[1120px]:px-3 transition-colors cursor-pointer select-none ${
              vibe === item.id ? 'text-white' : 'text-white/62 hover:text-white/90'
            }`}
          >
            {t(`soundwave.vibes.${item.id}`)}
          </button>
        ))}
      </div>
    </div>
  );
});
