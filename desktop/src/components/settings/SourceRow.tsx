import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from '../../lib/icons';
import { type MusicSourceId, useSettingsStore } from '../../stores/settings';
import { LiquidSwitch } from '../ui/LiquidSwitch';
import { SettingRow } from './SettingsKit';

export const SOURCE_META: Record<MusicSourceId, { label: string; dot: string }> = {
  soundcloud: { label: 'SoundCloud', dot: '#ff5500' },
  zaycev: { label: 'Зайцев.нет', dot: '#3b82f6' },
  youtube: { label: 'YouTube Music', dot: '#ef4444' },
};

/** Ordered list of download sources: arrows change the priority, switches turn them off. */
export const SourceRow = React.memo(function SourceRow() {
  const { t } = useTranslation();
  const sources = useSettingsStore((s) => s.musicSources);
  const setSources = useSettingsStore((s) => s.setMusicSources);
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= sources.length) return;
    const next = [...sources];
    [next[i], next[j]] = [next[j], next[i]];
    setSources(next);
  };
  const toggle = (i: number) =>
    setSources(sources.map((s, k) => (k === i ? { ...s, enabled: !s.enabled } : s)));
  const arrow =
    'ui-icon w-7 h-7 rounded-full flex items-center justify-center text-white/62 hover:text-white cursor-pointer disabled:opacity-20 disabled:pointer-events-none';
  return (
    <SettingRow title={t('settings.sources')} desc={t('settings.sourcesDesc')} stacked>
      <div className="flex flex-col">
        {sources.map((src, i) => {
          const meta = SOURCE_META[src.id];
          return (
            <div
              key={src.id}
              className="source-row -mx-2.5 flex h-12 items-center gap-3 rounded-[12px] px-2.5 hover:bg-white/[0.05]"
            >
              <span className="w-5 text-[13px] tabular-nums text-white/55 text-center">
                {i + 1}
              </span>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: meta.dot }}
              />
              <span
                className={`min-w-0 flex-1 truncate text-[14px] font-semibold ${src.enabled ? 'text-white' : 'text-white/55'}`}
              >
                {meta.label}
              </span>
              <button
                type="button"
                className={arrow}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                aria-label={t('settings.sourceUp')}
              >
                <ChevronUp size={16} />
              </button>
              <button
                type="button"
                className={arrow}
                disabled={i === sources.length - 1}
                onClick={() => move(i, 1)}
                aria-label={t('settings.sourceDown')}
              >
                <ChevronDown size={16} />
              </button>
              <LiquidSwitch checked={src.enabled} onChange={() => toggle(i)} />
            </div>
          );
        })}
      </div>
    </SettingRow>
  );
});
