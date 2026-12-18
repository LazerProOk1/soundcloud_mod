import type React from 'react';

/**
 * One settings section: anchor for the side navigation (`id`), a big title, an optional
 * one-line description and an action on the right (e.g. "Reset").
 */
export function SettingsSection({
  id,
  title,
  desc,
  action,
  children,
}: {
  id: string;
  title: React.ReactNode;
  desc?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`settings-${id}`}
      aria-labelledby={`settings-title-${id}`}
      data-settings-id={id}
      className="settings-section scroll-mt-4"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`settings-title-${id}`}>{title}</h2>
          {desc && (
            <div className="workspace-settings-description mt-1 text-[13px] tabular-nums">
              {desc}
            </div>
          )}
        </div>
        {action}
      </div>
      <div data-settings-rows="" className="space-y-3.5">
        {children}
      </div>
    </section>
  );
}

/**
 * Title + description on the left, control on the right. `stacked` puts the control under
 * the text instead (wide controls: segmented pickers, sliders, lists).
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
  const text = (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[14px] font-medium text-white/85">{title}</p>
        {value != null && (
          <span className="shrink-0 text-[12px] tabular-nums text-white/45">{value}</span>
        )}
      </div>
      {desc && (
        <p className="workspace-settings-description mt-0.5 text-[12px] leading-snug">{desc}</p>
      )}
    </div>
  );
  if (stacked) {
    return (
      <div className="workspace-settings-row space-y-3">
        {text}
        {children}
      </div>
    );
  }
  return (
    <div className="workspace-settings-row flex flex-wrap items-center justify-between gap-4">
      {text}
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsDivider() {
  return <div className="border-t border-white/[0.06]" />;
}
