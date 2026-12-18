import React from 'react';
import { fc } from '../../lib/formatters';

export type TabId = 'popular' | 'tracks' | 'playlists' | 'likes' | 'followers' | 'following';

export interface TabDescriptor<T extends string = string> {
  id: T;
  label: string;
  count?: number | null;
}

interface TabDockProps<T extends string = string> {
  tabs: ReadonlyArray<TabDescriptor<T>>;
  active: T;
  onChange: (id: T) => void;
  scope: string;
  label: string;
}

function TabDockImpl<T extends string>({ tabs, active, onChange, scope, label }: TabDockProps<T>) {
  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    if (index < 0 || !tabs.length) return;
    let next: number;
    switch (ev.key) {
      case 'ArrowRight':
        next = (index + 1) % tabs.length;
        break;
      case 'ArrowLeft':
        next = (index - 1 + tabs.length) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    ev.preventDefault();
    const id = tabs[next]!.id;
    const target = ev.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${id}"]`);
    onChange(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="studio-entity-tabs">
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${scope}-tab-${tab.id}`}
            aria-controls={`${scope}-panel`}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            data-tab={tab.id}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
            {tab.count != null && <span className="tabular-nums">{fc(tab.count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

export const TabDock = React.memo(TabDockImpl) as typeof TabDockImpl;
