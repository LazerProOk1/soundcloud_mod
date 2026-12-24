import React, { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bandAt, bandX, curvePath, gainAt, gainY } from '../../../lib/eq-curve';
import {
  EQ_BAND_COUNT,
  EQ_LABELS,
  EQ_MAX_GAIN,
  EQ_MIN_GAIN,
  EQ_PRESETS,
} from '../../../lib/equalizer';
import { Plus, RotateCcw, X } from '../../../lib/icons';
import { useSettingsStore } from '../../../stores/settings';
import { LiquidSwitch } from '../../ui/LiquidSwitch';
import { useHighlight } from '../../ui/useHighlight';
import { nodeLeft, useEqualizerPaint } from './useEqualizerPaint';
import './equalizer.css';

const FLAT = Array(EQ_BAND_COUNT).fill(0);
const BANDS = Array.from({ length: EQ_BAND_COUNT }, (_, i) => i);
/** How near to a point, in pixels, the pointer has to be to take hold of it alone. */
const GRIP = 18;

const signed = (gain: number) => `${gain > 0 ? '+' : ''}${gain.toFixed(1)}`;

/** Name of the preset in use; an own name comes first. */
export function useEqName(): string {
  const { t, i18n } = useTranslation();
  const enabled = useSettingsStore((s) => s.eqEnabled);
  const id = useSettingsStore((s) => s.eqPreset);
  const own = useSettingsStore((s) => s.eqCustomPresets.find((preset) => preset.id === id)?.name);
  if (!enabled) return t('settings.off');
  const preset = EQ_PRESETS[id];
  return own ?? (i18n.language === 'ru' ? preset?.labelRu : preset?.label) ?? t('eq.custom');
}

function setBand(index: number, gain: number) {
  const { eqGains, eqEnabled, setEqBand, setEqEnabled } = useSettingsStore.getState();
  // Touched while it is off, the equalizer goes on: that is what the listener wants.
  if (!eqEnabled) setEqEnabled(true);
  const kept = Math.max(EQ_MIN_GAIN, Math.min(EQ_MAX_GAIN, gain));
  if (eqGains[index] !== kept) setEqBand(index, kept);
}

/* ── The curve ────────────────────────────────────────────────── */

const Curve = React.memo(function Curve() {
  const { t } = useTranslation();
  const enabled = useSettingsStore((s) => s.eqEnabled);
  const gains = useSettingsStore((s) => s.eqGains);
  const board = useRef<HTMLDivElement>(null);
  /** The point under the pointer while it is pressed. */
  const held = useRef<number | null>(null);
  /** `alone`: one point is held; otherwise the pointer draws over all it passes. */
  const drag = useRef<{ alone: boolean; band: number; gain: number } | null>(null);
  const [near, setNear] = useState<number | null>(null);
  const id = useId();
  useEqualizerPaint(board, held);

  const point = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    const y = ((e.clientY - box.top) / box.height) * 100;
    const band = bandAt(x);
    const off = Math.hypot(
      ((x - bandX(band)) / 100) * box.width,
      ((y - gainY(enabled ? gains[band] : 0)) / 100) * box.height,
    );
    return { band, gain: gainAt(y), onPoint: off < GRIP };
  };

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { band, gain, onPoint } = point(e);
    drag.current = { alone: onPoint, band, gain };
    held.current = band;
    setNear(band);
    board.current?.querySelectorAll<HTMLElement>('.eq-node')[band]?.focus({ preventScroll: true });
    if (!onPoint) setBand(band, gain);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const at = point(e);
    const from = drag.current;
    if (!from) {
      setNear(at.band);
      return;
    }
    if (from.alone) {
      setBand(from.band, at.gain);
      return;
    }
    // A quick stroke skips columns: they get what lies between its two ends.
    const steps = Math.abs(at.band - from.band);
    for (let n = 1; n < steps; n++) {
      const band = from.band + Math.sign(at.band - from.band) * n;
      setBand(band, Math.round((from.gain + ((at.gain - from.gain) * n) / steps) * 2) / 2);
    }
    setBand(at.band, at.gain);
    drag.current = { alone: false, band: at.band, gain: at.gain };
    held.current = at.band;
    setNear(at.band);
  };
  const up = () => {
    drag.current = null;
    held.current = null;
  };

  const key = (e: React.KeyboardEvent, band: number) => {
    const gain = gains[band] ?? 0;
    const to = {
      ArrowUp: gain + 0.5,
      ArrowDown: gain - 0.5,
      PageUp: gain + 3,
      PageDown: gain - 3,
      Home: EQ_MIN_GAIN,
      End: EQ_MAX_GAIN,
      '0': 0,
    }[e.key];
    const next = { ArrowLeft: band - 1, ArrowRight: band + 1 }[e.key];
    if (to === undefined && next === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    if (to !== undefined) setBand(band, to);
    else board.current?.querySelectorAll<HTMLElement>('.eq-node')[next ?? 0]?.focus();
  };

  return (
    <div>
      <div
        ref={board}
        className="eq-board"
        data-off={!enabled || undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => !drag.current && setNear(null)}
        onDoubleClick={(e) => setBand(bandAt(xOf(e)), 0)}
      >
        <canvas aria-hidden="true" />
        <div className="eq-grid" aria-hidden="true">
          {[12, 6, 0, -6, -12].map((gain) => (
            <span key={gain} style={{ top: `${gainY(gain)}%` }}>
              {gain > 0 ? `+${gain}` : gain}
            </span>
          ))}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
              <stop className="eq-far" offset="0.06" />
              <stop className="eq-mid" offset="0.5" />
              <stop className="eq-far" offset="0.94" />
            </linearGradient>
          </defs>
          <path className="eq-line" d={curvePath(FLAT)} />
          <path className="eq-fill" fill={`url(#${id})`} />
        </svg>
        {BANDS.map((band) => (
          <span
            key={band}
            role="slider"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t('eq.band', { hertz: EQ_LABELS[band] })}
            aria-valuemin={EQ_MIN_GAIN}
            aria-valuemax={EQ_MAX_GAIN}
            aria-valuenow={gains[band] ?? 0}
            aria-valuetext={`${signed(gains[band] ?? 0)} dB`}
            className="eq-node"
            data-near={near === band || undefined}
            style={{ left: nodeLeft(band), transform: `translateY(${gainY(0)}%)` }}
            onKeyDown={(e) => key(e, band)}
          >
            <i />
            <b data-under={(gains[band] ?? 0) > 6 || undefined}>{signed(gains[band] ?? 0)}</b>
          </span>
        ))}
      </div>
      <div className="eq-hertz" aria-hidden="true">
        {BANDS.map((band) => (
          <span key={band} data-near={near === band || undefined}>
            {EQ_LABELS[band]}
          </span>
        ))}
      </div>
    </div>
  );
});

function xOf(e: React.MouseEvent) {
  const box = e.currentTarget.getBoundingClientRect();
  return ((e.clientX - box.left) / box.width) * 100;
}

/* ── Presets ──────────────────────────────────────────────────── */

const Preset = React.memo(function Preset({
  id,
  name,
  gains,
  active,
  own,
}: {
  id: string;
  name: string;
  gains: readonly number[];
  active: boolean;
  own?: boolean;
}) {
  const { t } = useTranslation();
  const choose = () => {
    const { setEqGains, setEqPreset, setEqEnabled } = useSettingsStore.getState();
    setEqGains([...gains]);
    setEqPreset(id);
    setEqEnabled(true);
  };
  return (
    <div className="eq-preset group">
      <button type="button" onClick={choose} aria-pressed={active}>
        {/* Half of the board, so that a gentle preset has a shape too. */}
        <svg viewBox="0 16 100 68" preserveAspectRatio="none" aria-hidden="true">
          <path d={curvePath(gains)} />
        </svg>
        <span>{name}</span>
      </button>
      {own && (
        <button
          type="button"
          className="eq-preset-drop"
          onClick={() => useSettingsStore.getState().deleteEqPreset(id)}
          title={t('eq.deletePreset')}
          aria-label={t('eq.deletePreset')}
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
});

function SavePreset() {
  const { t } = useTranslation();
  const save = useSettingsStore((s) => s.saveEqPreset);
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <button type="button" className="eq-save" onClick={() => setDraft('')}>
        <Plus size={16} />
        {t('eq.savePreset')}
      </button>
    );
  return (
    <form
      className="eq-save is-open"
      onSubmit={(e) => {
        e.preventDefault();
        if (save(draft)) setDraft(null);
      }}
    >
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          // Only the name is given up, not the whole window.
          e.stopPropagation();
          setDraft(null);
        }}
        onBlur={() => !draft && setDraft(null)}
        maxLength={40}
        placeholder={t('eq.presetName')}
        aria-label={t('eq.presetName')}
      />
      <button type="submit" disabled={!draft.trim()} className="ui-primary press">
        {t('eq.save')}
      </button>
    </form>
  );
}

const Presets = React.memo(function Presets() {
  const { i18n } = useTranslation();
  const preset = useSettingsStore((s) => s.eqPreset);
  const enabled = useSettingsStore((s) => s.eqEnabled);
  const own = useSettingsStore((s) => s.eqCustomPresets);
  const ref = useRef<HTMLDivElement>(null);
  useHighlight(ref, '.eq-preset > button:first-child');
  return (
    <div ref={ref} className="eq-presets">
      {Object.entries(EQ_PRESETS).map(([id, { label, labelRu, gains }]) => (
        <Preset
          key={id}
          id={id}
          name={i18n.language === 'ru' ? labelRu : label}
          gains={gains}
          active={enabled && preset === id}
        />
      ))}
      {own.map(({ id, name, gains }) => (
        <Preset key={id} id={id} name={name} gains={gains} active={enabled && preset === id} own />
      ))}
      <SavePreset />
    </div>
  );
});

/* ── Parts used outside ───────────────────────────────────────── */

/** Back to flat, and the switch. */
export const EqualizerControls = React.memo(function EqualizerControls() {
  const { t } = useTranslation();
  const enabled = useSettingsStore((s) => s.eqEnabled);
  const bent = useSettingsStore((s) => s.eqGains.some((gain) => gain !== 0));
  return (
    <div className="flex items-center gap-3">
      {bent && (
        <button
          type="button"
          onClick={() => {
            const { setEqGains, setEqPreset } = useSettingsStore.getState();
            setEqGains([...FLAT]);
            setEqPreset('flat');
          }}
          title={t('eq.reset')}
          aria-label={t('eq.reset')}
          className="ui-icon press grid h-9 w-9 cursor-pointer place-items-center rounded-full text-white/65 hover:text-white"
        >
          <RotateCcw size={16} />
        </button>
      )}
      <LiquidSwitch
        checked={enabled}
        onChange={useSettingsStore.getState().setEqEnabled}
        label={t('eq.title')}
      />
    </div>
  );
});

export const EqualizerBoard = React.memo(function EqualizerBoard() {
  return (
    <div className="eq">
      <Curve />
      <Presets />
    </div>
  );
});
