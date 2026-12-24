import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AboutSection } from '../components/settings/AboutSection';
import { AccountSection } from '../components/settings/AccountSection';
import { AppearanceSection } from '../components/settings/AppearanceSection';
import { CacheSection } from '../components/settings/CacheSection';
import { DiscordSection } from '../components/settings/DiscordSection';
import { GeneralSection } from '../components/settings/GeneralSection';
import { InterfaceSection } from '../components/settings/InterfaceSection';
import { LyricsSection } from '../components/settings/LyricsSection';
import { PlaybackSection } from '../components/settings/PlaybackSection';
import { ShortcutsSection } from '../components/settings/ShortcutsSection';
import { matchSettingsGroup } from '../components/settings/settings-search';
import { TransitionsSection } from '../components/settings/TransitionsSection';
import { WaveSection } from '../components/settings/WaveSection';
import { useHighlight } from '../components/ui/useHighlight';
import {
  AudioLines,
  Command,
  Download,
  Globe,
  Info,
  MessageCircle,
  MicVocal,
  Palette,
  Search,
  Shuffle,
  SlidersHorizontal,
  User,
  Volume2,
  X,
} from '../lib/icons';
import { isMac } from '../lib/platform';

/** Side navigation, in page order. `id` matches the section's `SettingsSection id`. */
const NAV: Array<{ id: string; labelKey: string; icon: React.ReactNode }> = [
  { id: 'general', labelKey: 'settings.general', icon: <Globe size={19} /> },
  { id: 'appearance', labelKey: 'settings.appearance', icon: <Palette size={19} /> },
  { id: 'interface', labelKey: 'settings.interface', icon: <SlidersHorizontal size={19} /> },
  { id: 'playback', labelKey: 'settings.playback', icon: <Volume2 size={19} /> },
  { id: 'transitions', labelKey: 'settings.navTransitions', icon: <Shuffle size={19} /> },
  { id: 'lyrics', labelKey: 'settings.lyrics', icon: <MicVocal size={19} /> },
  { id: 'wave', labelKey: 'nav.soundwave', icon: <AudioLines size={19} /> },
  { id: 'discord', labelKey: 'settings.navDiscord', icon: <MessageCircle size={19} /> },
  { id: 'shortcuts', labelKey: 'shortcuts.title', icon: <Command size={19} /> },
  { id: 'cache', labelKey: 'settings.cache', icon: <Download size={19} /> },
  { id: 'account', labelKey: 'settings.account', icon: <User size={19} /> },
  { id: 'about', labelKey: 'settings.about', icon: <Info size={19} /> },
];

export function Settings() {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useHighlight(navRef);
  const [query, setQuery] = useState('');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(NAV[0].id);

  const sections = useCallback(
    () => [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-settings-id]') ?? [])],
    [],
  );

  // Keep the controls mounted: filtering must not reset sliders, dialogs or live settings.
  useEffect(() => {
    const groups = sections();
    const filter = () => {
      const next = new Set<string>();
      for (const section of groups) {
        const id = section.dataset.settingsId ?? '';
        const item = NAV.find((entry) => entry.id === id);
        const rows = [...section.querySelectorAll<HTMLElement>('[data-settings-rows] > *')];
        const heading = `${item ? t(item.labelKey) : ''} ${section.firstElementChild?.textContent ?? ''}`;
        const groupName = (row: HTMLElement) =>
          row.closest('[data-settings-group]')?.querySelector('h3')?.textContent ?? '';
        const matches = matchSettingsGroup(
          query,
          heading,
          rows.length ? rows.map((row) => `${groupName(row)} ${row.textContent}`) : [''],
        );
        rows.forEach((row, i) => {
          row.hidden = !matches[i];
        });
        for (const group of section.querySelectorAll<HTMLElement>('[data-settings-group]')) {
          group.hidden = !group.querySelector('[data-settings-rows] > :not([hidden])');
        }
        // The picture explains the whole page, not the one row that was looked for.
        const stage = section.querySelector<HTMLElement>('[data-settings-stage]');
        if (stage) stage.hidden = !!query.trim();
        const found = matches.some(Boolean);
        if (!found) next.add(id);
        // The search shows everything it found; otherwise one section fills the page.
        section.hidden = query.trim() ? !found : id !== active;
      }
      setHidden((prev) =>
        prev.size === next.size && [...next].every((id) => prev.has(id)) ? prev : next,
      );
    };
    filter();
    if (!query.trim()) return;
    // Conditional rows and fetched labels can change while the user is still searching.
    const observer = new MutationObserver(filter);
    for (const section of groups)
      observer.observe(section, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [query, active, sections, t]);

  useEffect(() => {
    const findInSettings = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey
      )
        return;
      if (e.code !== 'KeyF' && e.key.toLowerCase() !== 'f') return;
      if (
        document.querySelector(
          '[aria-modal="true"], [role="dialog"][data-state="open"], dialog[open]',
        )
      )
        return;
      const field = searchRef.current;
      if (!field || field.closest('[inert], [aria-hidden="true"]')) return;
      e.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener('keydown', findInSettings);
    return () => window.removeEventListener('keydown', findInSettings);
  }, []);

  const open = (id: string) => {
    setQuery('');
    setActive(id);
    pageRef.current?.scrollTo({ top: 0 });
  };

  const nav = NAV.filter((item) => !hidden.has(item.id));
  const nothingFound = query.trim() !== '' && nav.length === 0;

  const navButton = (item: (typeof NAV)[number]) => {
    const current = !query.trim() && active === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => open(item.id)}
        aria-current={current ? 'page' : undefined}
        className={`flex h-11 shrink-0 items-center gap-3.5 rounded-[12px] px-3.5 text-left text-[14.5px] font-medium transition-colors cursor-pointer @3xl:w-full ${
          current ? 'text-white' : 'text-white/75 hover:text-white'
        }`}
      >
        {item.icon}
        {t(item.labelKey)}
      </button>
    );
  };

  const search = (
    <div className="relative">
      <Search
        size={16}
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60"
      />
      <input
        ref={searchRef}
        type="search"
        aria-label={t('settings.searchPlaceholder')}
        aria-keyshortcuts="Control+F Meta+F"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && query) {
            e.preventDefault();
            e.stopPropagation();
            setQuery('');
          }
        }}
        placeholder={t('settings.searchPlaceholder')}
        className="bar-control h-10 w-full rounded-full border border-transparent pl-10 pr-14 text-[14px] text-white outline-none placeholder:text-white/55 focus:border-white/25 [&::-webkit-search-cancel-button]:hidden"
      />
      {query ? (
        <button
          type="button"
          onClick={() => {
            setQuery('');
            searchRef.current?.focus();
          }}
          aria-label={t('common.clear')}
          className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center ui-icon rounded-full text-white/60 hover:text-white cursor-pointer"
        >
          <X size={15} />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[12px] text-white/55"
        >
          {isMac() ? '⌘ F' : 'Ctrl F'}
        </kbd>
      )}
    </div>
  );

  return (
    // Breakpoints follow the width of the content area (a container query), not the window:
    // with the sidebar open, a 1000 px window left the settings themselves under 500 px.
    // The list and the page scroll each on its own: the wheel moves what is under the pointer.
    <div className="@container absolute inset-0">
      <div className="mx-auto flex h-full max-w-[1160px] flex-col @3xl:flex-row">
        <aside className="settings-nav shrink-0 space-y-4 px-6 pt-8 @3xl:w-[284px] @3xl:pt-10">
          <h1 className="px-3.5 text-[24px] font-bold tracking-[-0.035em] text-white">
            {t('settings.title')}
          </h1>
          {search}
          <nav
            ref={navRef}
            aria-label={t('settings.title')}
            className="settings-list -mx-6 flex gap-1 px-6 @3xl:flex-col @3xl:gap-0.5"
          >
            {nav.map(navButton)}
          </nav>
        </aside>

        <div ref={pageRef} className="settings-page min-h-0 min-w-0 flex-1 px-6 pt-8 @3xl:pt-10">
          <div ref={rootRef} className="max-w-[780px]">
            {nothingFound && (
              <p role="status" className="py-10 text-center text-[14px] text-white/65">
                {t('settings.searchEmpty')}
              </p>
            )}
            <GeneralSection />
            <AppearanceSection />
            <InterfaceSection />
            <PlaybackSection />
            <TransitionsSection />
            <LyricsSection />
            <WaveSection />
            <DiscordSection />
            <ShortcutsSection />
            <CacheSection />
            <AccountSection />
            <AboutSection />
          </div>
        </div>
      </div>
    </div>
  );
}
