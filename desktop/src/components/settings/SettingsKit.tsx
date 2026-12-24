import type React from 'react';
import { LiquidSwitch } from '../ui/LiquidSwitch';
import { RANGE_CLS } from '../ui/rangeClass';
import './settings.css';

/**
 * One page of the settings: a big title, what it does drawn on a stage, and groups of rows.
 * The search shows and hides rows by `data-settings-rows`, so every row stands inside a group.
 */
export function SettingsSection({
  id,
  title,
  desc,
  action,
  stage,
  children,
}: {
  id: string;
  title: React.ReactNode;
  desc?: React.ReactNode;
  action?: React.ReactNode;
  /** A live picture of what the settings below change. */
  stage?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section data-settings-id={id} className="settings-section">
      <div
        data-settings-head=""
        className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"
      >
        <div className="min-w-0">
          <h2 className="text-[44px] font-bold leading-[1.05] tracking-[-0.045em] text-white">
            {title}
          </h2>
          {desc && (
            <div className="mt-2.5 max-w-[560px] text-[14.5px] leading-relaxed tabular-nums text-white/70">
              {desc}
            </div>
          )}
        </div>
        {action}
      </div>
      {stage && (
        <div data-settings-stage="" className="settings-stage">
          {stage}
        </div>
      )}
      <div className="space-y-9">{children}</div>
    </section>
  );
}

/** Rows that belong together, on one card; `title` names them when a page has several. */
export function SettingsGroup({
  title,
  children,
}: {
  title?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-settings-group="">
      {title && (
        <h3 className="mb-3 px-1 text-[17px] font-semibold tracking-[-0.02em] text-white">
          {title}
        </h3>
      )}
      <div data-settings-rows="" className="settings-card ui-card">
        {children}
      </div>
    </div>
  );
}

/**
 * Title and description on the left, the control on the right; a control that does not fit goes
 * under the text. `stacked` puts it there always (sliders, lists, tiles).
 */
export function SettingRow({
  title,
  desc,
  value,
  stacked,
  children,
}: {
  title: React.ReactNode;
  desc?: React.ReactNode;
  /** Short current value shown next to the title (e.g. "75%"). */
  value?: React.ReactNode;
  stacked?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={
        stacked ? 'space-y-4' : 'flex flex-wrap items-center justify-between gap-x-8 gap-y-3'
      }
    >
      <div className={stacked ? '' : 'min-w-[200px] flex-[1_1_280px]'}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-medium text-white">{title}</p>
          {value != null && (
            <span className="shrink-0 text-[14px] tabular-nums text-white/75">{value}</span>
          )}
        </div>
        {desc && (
          <p className="mt-1 max-w-[520px] text-[13px] leading-[1.45] text-pretty text-white/60">
            {desc}
          </p>
        )}
      </div>
      {stacked ? children : <div className="max-w-full shrink-0">{children}</div>}
    </div>
  );
}

/** A switch with its name: the most common row. */
export function SwitchRow({
  title,
  desc,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  desc?: React.ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SettingRow title={title} desc={desc}>
      <LiquidSwitch checked={checked} onChange={onChange} disabled={disabled} label={title} />
    </SettingRow>
  );
}

/** A slider under its name, with the value beside the name. */
export function SliderRow({
  title,
  desc,
  value,
  shown,
  min,
  max,
  step = 1,
  onChange,
}: {
  title: string;
  desc?: React.ReactNode;
  value: number;
  /** The value in words, e.g. "5 s". */
  shown: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <SettingRow title={title} desc={desc} value={shown} stacked>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={title}
        aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        className={RANGE_CLS}
      />
    </SettingRow>
  );
}
