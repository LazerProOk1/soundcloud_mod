import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  FONT_FILE_ACCEPT,
  importFontFile,
  isFontInstalled,
  removeFontFile,
  sanitizeFontName,
} from '../../lib/interface-font';
import { UI_SCALE_MAX, UI_SCALE_MIN, UI_SCALE_STEP } from '../../lib/ui-scale';
import { useSettingsStore } from '../../stores/settings';
import { PILL_BTN } from '../ui/buttonClass';
import { SettingRow, SliderRow } from './SettingsKit';

const btnCls = PILL_BTN;
const inputCls =
  'bar-control h-9 flex-1 min-w-[180px] rounded-[11px] border border-transparent px-4 text-[14px] text-white outline-none placeholder:text-white/55 focus:border-white/25';

export const ScaleRow = React.memo(function ScaleRow() {
  const { t } = useTranslation();
  const uiScale = useSettingsStore((s) => s.uiScale);
  const setUiScale = useSettingsStore((s) => s.setUiScale);
  return (
    <SliderRow
      title={t('settings.uiScale')}
      desc={t('settings.uiScaleDesc')}
      value={uiScale}
      shown={`${uiScale}%`}
      min={UI_SCALE_MIN}
      max={UI_SCALE_MAX}
      step={UI_SCALE_STEP}
      onChange={setUiScale}
    />
  );
});

export const FontRow = React.memo(function FontRow() {
  const { t } = useTranslation();
  const name = useSettingsStore((s) => s.customFontName);
  const file = useSettingsStore((s) => s.customFontFile);
  const setCustomFont = useSettingsStore((s) => s.setCustomFont);
  const [draft, setDraft] = useState(name);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(name), [name]);

  const applyInstalled = () => {
    const clean = sanitizeFontName(draft);
    if (!clean) return;
    if (!isFontInstalled(clean)) {
      toast.error(t('settings.fontNotFound', { name: clean }));
      return;
    }
    void removeFontFile(file);
    setCustomFont(clean, '');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    const result = await importFontFile(picked).catch(() => null);
    if (!result) {
      toast.error(t('settings.fontFileFailed'));
      return;
    }
    if (file && file !== result.fileName) void removeFontFile(file);
    setCustomFont(result.family, result.fileName);
  };

  const reset = () => {
    void removeFontFile(file);
    setCustomFont('', '');
  };

  return (
    <SettingRow
      title={t('settings.font')}
      desc={name ? t('settings.fontCurrent', { name }) : t('settings.fontDesc')}
      stacked
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && applyInstalled()}
          placeholder={t('settings.fontPlaceholder')}
          className={inputCls}
        />
        <button type="button" onClick={applyInstalled} className={btnCls}>
          {t('settings.fontApply')}
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} className={btnCls}>
          {t('settings.fontFromFile')}
        </button>
        {name && (
          <button type="button" onClick={reset} className={btnCls}>
            {t('settings.reset')}
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={FONT_FILE_ACCEPT}
          className="hidden"
          onChange={(e) => void onFile(e)}
        />
      </div>
    </SettingRow>
  );
});
