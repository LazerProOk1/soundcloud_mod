import * as Popover from '@radix-ui/react-popover';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  downloadWallpaper,
  getWallpaperUrl,
  listWallpapers,
  removeWallpaper,
  saveWallpaperFromBuffer,
} from '../../lib/cache';
import { hslToHex, hueOfHex } from '../../lib/color';
import { Check, Link, Loader2, Pipette, Upload, X } from '../../lib/icons';
import { isOwnPicture, LIVING_BACKGROUNDS, livingLook } from '../../lib/wallpapers';
import { type PanelStyle, useSettingsStore } from '../../stores/settings';
import { PILL_BTN } from '../ui/buttonClass';
import { ScenePreview } from './ScenePreview';
import { SettingRow, SettingsGroup, SettingsSection, SliderRow } from './SettingsKit';
import { FontRow, ScaleRow } from './TextRows';

const PRESET_COLORS = [
  '#ff5500',
  '#ffffff',
  '#ff3366',
  '#7c3aed',
  '#3b82f6',
  '#06b6d4',
  '#10b981',
  '#eab308',
  '#ef4444',
];

/* ── Wallpaper Picker ───────────────────────────────────── */

const WallpaperPicker = React.memo(function WallpaperPicker() {
  const { t } = useTranslation();
  const backgroundImage = useSettingsStore((s) => s.backgroundImage);
  const setBackgroundImage = useSettingsStore((s) => s.setBackgroundImage);
  const chosenLook = livingLook(backgroundImage);

  const [wallpapers, setWallpapers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listWallpapers().then((names) => {
      setWallpapers(names);
      setLoading(false);
    });
  }, []);

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const buffer = await file.arrayBuffer();
        const name = await saveWallpaperFromBuffer(buffer, file.name);
        setWallpapers((prev) => [...prev, name]);
        setBackgroundImage(name);
        toast.success(t('settings.wallpaperAdded'));
      } catch {
        toast.error(t('common.error'));
      }
      e.target.value = '';
    },
    [setBackgroundImage, t],
  );

  const handleDownloadUrl = useCallback(async () => {
    const url = urlInput.trim();
    if (!url) return;
    setDownloading(true);
    try {
      const name = await downloadWallpaper(url);
      setWallpapers((prev) => [...prev, name]);
      setBackgroundImage(name);
      setUrlInput('');
      setShowUrlInput(false);
      toast.success(t('settings.wallpaperAdded'));
    } catch {
      toast.error(t('settings.bgLoadError'));
    } finally {
      setDownloading(false);
    }
  }, [urlInput, setBackgroundImage, t]);

  const handleRemove = useCallback(
    async (name: string) => {
      await removeWallpaper(name);
      setWallpapers((prev) => prev.filter((w) => w !== name));
      if (backgroundImage === name) {
        setBackgroundImage('');
      }
    },
    [backgroundImage, setBackgroundImage],
  );

  const handleSelect = useCallback(
    (name: string) => {
      setBackgroundImage(backgroundImage === name ? '' : name);
    },
    [backgroundImage, setBackgroundImage],
  );

  return (
    <div className="space-y-4">
      {/* Wallpaper grid */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4">
        {[{ id: '', look: null, labelKey: 'settings.sceneCover' }, ...LIVING_BACKGROUNDS].map(
          ({ id, look, labelKey }) => {
            const selected = !isOwnPicture(backgroundImage) && chosenLook === look;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => setBackgroundImage(id)}
                className={`press-soft relative aspect-video overflow-hidden rounded-[14px] cursor-pointer ${optionRing(selected)}`}
              >
                <ScenePreview look={look} />
                <span className="wallpaper-name">{t(labelKey)}</span>
                {selected && <SelectedCheck />}
              </button>
            );
          },
        )}

        {/* Saved wallpapers */}
        {wallpapers.map((name) => {
          const url = getWallpaperUrl(name);
          const selected = backgroundImage === name;
          return (
            <div
              key={name}
              className={`press-soft group relative aspect-video overflow-hidden rounded-[14px] cursor-pointer ${optionRing(selected)}`}
              onClick={() => handleSelect(name)}
            >
              {url && <img src={url} alt="" className="h-full w-full object-cover" />}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemove(name);
                }}
                className="absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-500/80 cursor-pointer"
              >
                <X size={10} className="text-white" />
              </button>
              {selected && <SelectedCheck />}
            </div>
          );
        })}

        {loading && (
          <div className="flex aspect-video items-center justify-center rounded-[14px] ui-card">
            <Loader2 size={14} className="animate-spin text-white/55" />
          </div>
        )}

        {/* Add from file */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="press flex aspect-video flex-col items-center justify-center gap-1 rounded-[14px] bar-control text-white/75 hover:text-white cursor-pointer"
        >
          <Upload size={18} />
          <span className="text-[13px] font-medium">{t('settings.addFile')}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelect}
          className="hidden"
        />

        {/* Add from URL */}
        <button
          type="button"
          onClick={() => setShowUrlInput(!showUrlInput)}
          className={`press flex aspect-video flex-col items-center justify-center gap-1 rounded-[14px] cursor-pointer ${
            showUrlInput
              ? 'bar-control is-active text-white'
              : 'bar-control text-white/55 hover:text-white'
          }`}
        >
          <Link size={18} />
          <span className="text-[13px] font-medium">URL</span>
        </button>
      </div>

      {/* URL download input */}
      {showUrlInput && (
        <div className="flex gap-2 animate-fade-in-up">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleDownloadUrl()}
            placeholder={t('settings.bgUrlPlaceholder')}
            className="flex-1 px-4 py-2.5 rounded-[14px] bar-control border border-transparent text-[13px] text-white/80 placeholder:text-white/55 focus:border-white/25 outline-none"
            autoFocus
          />
          <button
            onClick={handleDownloadUrl}
            disabled={downloading || !urlInput.trim()}
            className={PILL_BTN}
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : t('settings.download')}
          </button>
        </div>
      )}
    </div>
  );
});

/* ── Accent From Wallpaper ──────────────────────────────── */

function AccentFromWallpaperBtn({
  backgroundImage,
  onColor,
}: {
  backgroundImage: string;
  onColor: (hex: string) => void;
}) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const extract = useCallback(async () => {
    setLoading(true);
    try {
      const { getWallpaperUrl } = await import('../../lib/cache');
      const url = getWallpaperUrl(backgroundImage);
      if (!url) return;

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const SIZE = 80; // downsample for speed
          canvas.width = SIZE;
          canvas.height = SIZE;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('no ctx'));
            return;
          }
          ctx.drawImage(img, 0, 0, SIZE, SIZE);
          const { data } = ctx.getImageData(0, 0, SIZE, SIZE);

          // Collect saturated pixels with decent brightness
          const colors: [number, number, number][] = [];
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i],
              g = data[i + 1],
              b = data[i + 2];
            const max = Math.max(r, g, b),
              min = Math.min(r, g, b);
            const lightness = (max + min) / 510; // 0..1
            const saturation = max === 0 ? 0 : (max - min) / max;
            // Skip near-white, near-black, near-grey
            if (saturation > 0.3 && lightness > 0.1 && lightness < 0.9) {
              colors.push([r, g, b]);
            }
          }

          if (colors.length === 0) {
            // Fallback: just take the average of all pixels
            let sr = 0,
              sg = 0,
              sb = 0;
            const total = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
              sr += data[i];
              sg += data[i + 1];
              sb += data[i + 2];
            }
            const hex =
              '#' +
              [sr, sg, sb]
                .map((c) =>
                  Math.round(c / total)
                    .toString(16)
                    .padStart(2, '0'),
                )
                .join('');
            onColor(hex);
            resolve();
            return;
          }

          // Pick the most vibrant (highest saturation * brightness) color from clusters
          let best: [number, number, number] = colors[0];
          let bestScore = 0;
          for (const [r, g, b] of colors) {
            const max = Math.max(r, g, b),
              min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const bright = max / 255;
            const score = sat * bright;
            if (score > bestScore) {
              bestScore = score;
              best = [r, g, b];
            }
          }

          const hex = `#${best.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
          onColor(hex);
          resolve();
        };
        img.onerror = reject;
        img.src = url;
      });
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [backgroundImage, onColor]);

  return (
    <button
      type="button"
      onClick={extract}
      disabled={loading}
      className="press flex h-8 items-center gap-2 rounded-[10px] bar-control px-3.5 text-[13px] font-semibold text-white/80 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : <Pipette size={14} />}
      {t('settings.accentFromWallpaper')}
    </button>
  );
}

/* ── Option tiles (themes, wallpapers) ──────────────────── */

/** Idle options get a hairline ring; the selected one an accent ring plus a check badge. */
function optionRing(selected: boolean) {
  return selected ? 'ring-2 ring-white' : 'ring-1 ring-white/[0.08] hover:ring-white/25';
}

function SelectedCheck() {
  return (
    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-black shadow-md">
      <Check size={12} />
    </span>
  );
}

/** Light in-app colour picker: a hue strip plus a hex field (the native one is a white OS box). */
function AccentPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={t('settings.accentPick')}
          className="press flex h-9 w-9 items-center justify-center rounded-full bar-control text-white/70 hover:text-white cursor-pointer"
        >
          <Pipette size={13} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={8}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-[200] w-[240px] space-y-3 rounded-[22px] app-surface p-4 outline-none"
        >
          <input
            type="range"
            min={0}
            max={359}
            value={hueOfHex(value)}
            onChange={(e) => onChange(hslToHex(Number(e.target.value), 90, 55))}
            aria-label={t('settings.accentPick')}
            className="hue-range w-full"
          />
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 shrink-0 rounded-full" style={{ background: value }} />
            <input
              value={draft}
              spellCheck={false}
              onChange={(e) => {
                setDraft(e.target.value);
                if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
              }}
              className="h-8 min-w-0 flex-1 rounded-[10px] bar-control border border-transparent px-3 text-[13px] tabular-nums text-white outline-none focus:border-white/25"
            />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ── Panel style ────────────────────────────────────────── */

const PANEL_STYLES: PanelStyle[] = ['liquid', 'gloss', 'flat'];

/** The three looks of the panels as small scenes: seen before they are chosen. */
const PanelStylePicker = React.memo(function PanelStylePicker() {
  const { t } = useTranslation();
  const chosen = useSettingsStore((s) => s.panelStyle);
  const choose = useSettingsStore((s) => s.setPanelStyle);
  return (
    <div>
      <div
        role="radiogroup"
        aria-label={t('settings.liquidGlass')}
        className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-5"
      >
        {PANEL_STYLES.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={chosen === id}
            data-look={id}
            onClick={() => choose(id)}
            className="style-tile"
          >
            <span className="style-tile-scene">
              <ScenePreview look="glass" />
              <span className="style-tile-panel">
                <i />
                <span>
                  <b />
                  <b />
                </span>
              </span>
            </span>
            <span className="mt-3 block text-[14px] font-semibold text-white">
              {t(`settings.panelStyle_${id}`)}
            </span>
            <span className="mt-1 block text-[13px] leading-snug text-white/60">
              {t(`settings.panelStyleDesc_${id}`)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
});

/* ── Appearance Section ─────────────────────────────────── */

export const AppearanceSection = React.memo(function AppearanceSection() {
  const { t } = useTranslation();
  const accentColor = useSettingsStore((s) => s.accentColor);
  const backgroundImage = useSettingsStore((s) => s.backgroundImage);
  const picture = isOwnPicture(backgroundImage);
  const backgroundOpacity = useSettingsStore((s) => s.backgroundOpacity);
  const backgroundBlur = useSettingsStore((s) => s.backgroundBlur);
  const setAccentColor = useSettingsStore((s) => s.setAccentColor);
  const lightStrength = useSettingsStore((s) => s.lightStrength);
  const setLightStrength = useSettingsStore((s) => s.setLightStrength);
  const living = !!livingLook(backgroundImage);
  const livingDim = useSettingsStore((s) => s.livingDim);
  const setLivingDim = useSettingsStore((s) => s.setLivingDim);
  const setBackgroundOpacity = useSettingsStore((s) => s.setBackgroundOpacity);
  const setBackgroundBlur = useSettingsStore((s) => s.setBackgroundBlur);
  const resetTheme = useSettingsStore((s) => s.resetTheme);

  return (
    <SettingsSection
      id="appearance"
      title={t('settings.appearance')}
      action={
        <button type="button" onClick={resetTheme} className={PILL_BTN}>
          {t('settings.resetDefaults')}
        </button>
      }
    >
      <SettingsGroup title={t('settings.liquidGlass')}>
        <PanelStylePicker />
      </SettingsGroup>

      <SettingsGroup title={t('settings.groupLight')}>
        <SliderRow
          title={t('settings.lightStrength')}
          desc={t('settings.lightStrengthDesc')}
          value={lightStrength}
          shown={`${lightStrength}%`}
          min={0}
          max={100}
          step={5}
          onChange={setLightStrength}
        />
        <SettingRow title={t('settings.accentColor')} desc={t('settings.accentDesc')} stacked>
          <div className="flex flex-wrap items-center gap-3">
            {PRESET_COLORS.map((color) => {
              const isActive = accentColor.toLowerCase() === color;
              return (
                <button
                  key={color}
                  type="button"
                  title={color}
                  onClick={() => setAccentColor(color)}
                  className={`press h-9 w-9 rounded-full cursor-pointer shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] ${
                    isActive ? 'ring-2 ring-white ring-offset-[3px] ring-offset-black/60' : ''
                  }`}
                  style={{ background: color }}
                />
              );
            })}
            <AccentPicker value={accentColor} onChange={setAccentColor} />
            {picture && (
              <AccentFromWallpaperBtn backgroundImage={backgroundImage} onColor={setAccentColor} />
            )}
          </div>
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup title={t('settings.backgroundImage')}>
        <SettingRow title={t('settings.livingBackgrounds')} desc={t('settings.livingDesc')} stacked>
          <WallpaperPicker />
        </SettingRow>
        {picture && (
          <SliderRow
            title={t('settings.bgOpacity')}
            value={Math.round(backgroundOpacity * 100)}
            shown={`${Math.round(backgroundOpacity * 100)}%`}
            min={0}
            max={90}
            onChange={(v) => setBackgroundOpacity(v / 100)}
          />
        )}
        {living && (
          <SliderRow
            title={t('settings.bgOpacity')}
            value={livingDim}
            shown={`${livingDim}%`}
            min={0}
            max={90}
            onChange={setLivingDim}
          />
        )}
        {(picture || living) && (
          <SliderRow
            title={t('settings.bgBlur')}
            value={backgroundBlur}
            shown={`${backgroundBlur} px`}
            min={0}
            max={40}
            onChange={setBackgroundBlur}
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t('settings.groupText')}>
        <ScaleRow />
        <FontRow />
      </SettingsGroup>
    </SettingsSection>
  );
});
