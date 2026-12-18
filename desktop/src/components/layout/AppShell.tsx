import * as Dialog from '@radix-ui/react-dialog';
import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { getCurrentTime, getDuration, handlePrev, seek } from '../../lib/audio';
import { getWallpaperUrl } from '../../lib/cache';
import { isMac } from '../../lib/platform';
import { useLyricsPrefetch } from '../../lib/useLyricsPrefetch';
import { toggleWindowFullscreen } from '../../lib/window';
import { useLyricsStore } from '../../stores/lyrics';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { TrackContextMenu } from '../music/track-menu/TrackContextMenu';
import { CommandPalette } from './CommandPalette';
import { NowPlayingBar } from './NowPlayingBar';
import { NowPlayingPanel } from './NowPlayingPanel';
import { ScrollReset } from './ScrollReset';
import { Sidebar, useLibraryRail } from './Sidebar';
import { Titlebar } from './Titlebar';

const LyricsPanel = lazy(() =>
  import('../music/LyricsPanel').then((module) => ({ default: module.LyricsPanel })),
);
const QueuePanel = lazy(() =>
  import('../music/QueuePanel').then((module) => ({ default: module.QueuePanel })),
);

/* ── Keybinding definitions ────────────────────────────────── */

interface Keybinding {
  key: string;
  label: string;
  group: 'playback' | 'navigation' | 'panels';
  display: string; // what to show in the UI (e.g. "Space", "←", "M")
}

const keybindings: Keybinding[] = [
  { key: ' ', label: 'kb.playPause', group: 'playback', display: 'Space' },
  { key: 'ArrowLeft', label: 'kb.seekBack', group: 'playback', display: '←' },
  { key: 'ArrowRight', label: 'kb.seekForward', group: 'playback', display: '→' },
  { key: 'n', label: 'kb.nextTrack', group: 'playback', display: 'N' },
  { key: 'p', label: 'kb.prevTrack', group: 'playback', display: 'P' },
  { key: 's', label: 'kb.shuffle', group: 'playback', display: 'S' },
  { key: 'r', label: 'kb.repeat', group: 'playback', display: 'R' },
  { key: 'ArrowUp', label: 'kb.volumeUp', group: 'playback', display: '↑' },
  { key: 'ArrowDown', label: 'kb.volumeDown', group: 'playback', display: '↓' },
  { key: 'm', label: 'kb.mute', group: 'playback', display: 'M' },
  { key: '/', label: 'kb.search', group: 'navigation', display: '/' },
  {
    key: 'Ctrl+K',
    label: 'kb.commandPalette',
    group: 'navigation',
    display: isMac() ? '⌘ K' : 'Ctrl K',
  },
  { key: 'q', label: 'kb.queue', group: 'panels', display: 'Q' },
  { key: 'l', label: 'kb.lyrics', group: 'panels', display: 'L' },
  { key: '[', label: 'kb.sidebar', group: 'panels', display: '[' },
  { key: 'F11', label: 'kb.fullscreen', group: 'panels', display: 'F11' },
  { key: 'Escape', label: 'kb.close', group: 'panels', display: 'Esc' },
  { key: 'Ctrl+/', label: 'kb.showBindings', group: 'panels', display: isMac() ? '⌘ /' : 'Ctrl /' },
];

const groupLabels = {
  playback: 'kb.groupPlayback',
  navigation: 'kb.groupNavigation',
  panels: 'kb.groupPanels',
} as const;

function getVolumeStep(repeatCount: number): number {
  if (repeatCount < 4) return 1;
  if (repeatCount < 10) return 2;
  if (repeatCount < 18) return 4;
  return 8;
}

/* ── Keybindings dialog ───────────────────────────────────── */

const KeyCap = ({ children }: { children: React.ReactNode }) => (
  <kbd className="inline-flex items-center justify-center min-w-[28px] h-[28px] px-1.5 rounded-lg bar-control text-[12px] font-semibold text-white/70 font-mono">
    {children}
  </kbd>
);

const KeybindingsDialog = React.memo(
  ({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) => {
    const { t } = useTranslation();

    const groups = (['playback', 'navigation', 'panels'] as const).map((g) => ({
      id: g,
      label: groupLabels[g],
      bindings: keybindings.filter((b) => b.group === g),
    }));

    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="dialog-content fixed z-[80] top-1/2 left-1/2 w-full max-w-[520px] app-surface rounded-[40px] overflow-hidden">
            {/* Header */}
            <div className="px-7 pt-6 pb-4 border-b border-white/[0.06]">
              <Dialog.Title className="text-[18px] font-bold text-white/90 tracking-tight">
                {t('kb.title')}
              </Dialog.Title>
              <Dialog.Description className="text-[12px] text-white/30 mt-1">
                {isMac() ? '⌘' : 'Ctrl'} + / {t('kb.toToggle')}
              </Dialog.Description>
            </div>

            {/* Body */}
            <div className="px-7 py-5 space-y-6 max-h-[60vh] overflow-y-auto">
              {groups.map((group) => (
                <div key={group.id}>
                  <h3 className="text-[11px] font-bold text-white/30 uppercase tracking-widest mb-3">
                    {t(group.label)}
                  </h3>
                  <div className="space-y-1">
                    {group.bindings.map((bind) => (
                      <div
                        key={bind.key}
                        className="flex items-center justify-between py-2 px-3 rounded-xl hover:bg-white/[0.03] transition-colors"
                      >
                        <span className="text-[13px] text-white/60">{t(bind.label)}</span>
                        <div className="flex items-center gap-1">
                          {bind.display.split(' ').map((part, i) => (
                            <KeyCap key={i}>{part}</KeyCap>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="px-7 py-4 border-t border-white/[0.06] flex justify-end">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="px-5 py-2 rounded-full bar-control text-[13px] font-semibold text-white/70 hover:text-white transition-all cursor-pointer"
                >
                  {t('kb.close')}
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  },
);

/* ── Backgrounds ───────────────────────────────────────────── */

const CustomBackground = React.memo(() => {
  const { bgName, bgOpacity, bgBlur } = useSettingsStore(
    useShallow((s) => ({
      bgName: s.backgroundImage,
      bgOpacity: s.backgroundOpacity,
      bgBlur: s.backgroundBlur,
    })),
  );

  const bgUrl = bgName ? getWallpaperUrl(bgName) : null;
  if (!bgUrl) return null;
  const blurInset = Math.max(24, bgBlur * 2);
  const blurScale = 1 + bgBlur / 160;
  return (
    <div className="absolute inset-0 z-[1] pointer-events-none overflow-hidden">
      <div
        className="absolute transition-[filter,transform] duration-500 ease-out"
        style={{
          inset: -blurInset,
          contain: 'paint',
          transform: 'translateZ(0)',
          willChange: 'filter',
        }}
      >
        <img
          src={bgUrl}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="w-full h-full object-cover select-none"
          style={{
            opacity: 0.18,
            filter: bgBlur > 0 ? `blur(${bgBlur}px)` : 'none',
            transform: `translateZ(0) scale(${blurScale})`,
            transformOrigin: 'center',
          }}
        />
      </div>
      <div
        className="absolute inset-0 bg-[rgb(8,8,10)] transition-opacity duration-300"
        style={{ opacity: bgOpacity }}
      />
    </div>
  );
});

const StableOutlet = React.memo(() => <Outlet />);

/* ── Helpers ───────────────────────────────────────────────── */

const isInputEl = (el: EventTarget | null) =>
  el instanceof HTMLInputElement ||
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLElement && el.isContentEditable);

/* ── AppShell ──────────────────────────────────────────────── */

export const AppShell = React.memo(() => {
  const mainRef = useRef<HTMLElement>(null);
  useLyricsPrefetch();

  const [queueOpen, setQueueOpen] = useState(false);
  const [kbOpen, setKbOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const lyricsOpen = useLyricsStore((s) => s.open);
  const volumeHoldRef = useRef<{ key: string | null; repeatCount: number; lastAt: number }>({
    key: null,
    repeatCount: 0,
    lastAt: 0,
  });
  const onQueueToggle = useCallback(() => setQueueOpen((v) => !v), []);
  const onQueueClose = useCallback(() => setQueueOpen(false), []);
  const onQueueOpen = useCallback(() => setQueueOpen(true), []);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const toggleDetails = useCallback(() => setDetailsOpen((value) => !value), []);
  const closeDetails = useCallback(() => setDetailsOpen(false), []);
  const navigate = useNavigate();
  const location = useLocation();
  const { collapsed, toggleCollapsed } = useLibraryRail();

  // Keep mutable refs so the keydown handler is registered exactly once and never re-added.
  const navigateRef = useRef(navigate);
  const toggleRailRef = useRef(toggleCollapsed);
  const queueOpenRef = useRef(queueOpen);
  const kbOpenRef = useRef(kbOpen);
  const commandPaletteOpenRef = useRef(commandPaletteOpen);
  navigateRef.current = navigate;
  toggleRailRef.current = toggleCollapsed;
  queueOpenRef.current = queueOpen;
  kbOpenRef.current = kbOpen;
  commandPaletteOpenRef.current = commandPaletteOpen;

  useEffect(() => {
    const openPalette = () => setCommandPaletteOpen(true);
    window.addEventListener('sc:open-command-palette', openPalette);
    return () => window.removeEventListener('sc:open-command-palette', openPalette);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('[role="dialog"][data-state="open"], [aria-modal="true"]')) return;
      const inInput = isInputEl(e.target);
      // e.code = physical key (layout-independent), e.key = character
      const code = e.code;

      // Ctrl+/ — toggle keybindings dialog (always)
      if ((e.key === '/' || code === 'Slash') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setKbOpen((v) => !v);
        return;
      }

      // Ctrl+K — toggle Command Palette (always, even in input)
      if (code === 'KeyK' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      // F11 — toggle fullscreen (always)
      if (code === 'F11' && !e.repeat) {
        e.preventDefault();
        void toggleWindowFullscreen();
        return;
      }

      // / — focus search (not in input)
      if ((e.key === '/' || code === 'Slash') && !inInput) {
        e.preventDefault();
        navigateRef.current('/search');
        return;
      }

      if (inInput) return;
      if (code === 'Space' && target?.closest('button, a[href], [role="button"], summary')) return;
      if (code.startsWith('Arrow') && target?.closest('[role="slider"], [role="tab"], select'))
        return;

      const player = usePlayerStore.getState();

      switch (code) {
        case 'Space':
          e.preventDefault();
          player.togglePlay();
          break;
        case 'ArrowRight':
          e.preventDefault();
          seek(Math.min(getCurrentTime() + 5, getDuration()));
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seek(Math.max(getCurrentTime() - 5, 0));
          break;
        case 'ArrowUp':
        case 'ArrowDown': {
          e.preventDefault();
          const now = performance.now();
          const hold = volumeHoldRef.current;
          const sameKeyHold = e.repeat && hold.key === code && now - hold.lastAt < 250;
          const repeatCount = sameKeyHold ? hold.repeatCount + 1 : 0;
          volumeHoldRef.current = {
            key: code,
            repeatCount,
            lastAt: now,
          };

          const direction = code === 'ArrowUp' ? 1 : -1;
          const step = getVolumeStep(repeatCount);
          player.setVolume(usePlayerStore.getState().volume + direction * step);
          break;
        }
        case 'KeyM': {
          const { volume, volumeBeforeMute } = usePlayerStore.getState();
          player.setVolume(volume > 0 ? 0 : volumeBeforeMute);
          break;
        }
        case 'KeyN':
          player.next();
          break;
        case 'KeyP':
          handlePrev();
          break;
        case 'KeyS':
          player.toggleShuffle();
          break;
        case 'KeyR':
          player.toggleRepeat();
          break;
        case 'KeyL':
          useLyricsStore.getState().toggle();
          break;
        case 'KeyQ':
          setQueueOpen((v) => !v);
          break;
        case 'BracketLeft':
          toggleRailRef.current();
          break;
        case 'Escape':
          if (commandPaletteOpenRef.current) {
            setCommandPaletteOpen(false);
            break;
          }
          if (kbOpenRef.current) {
            setKbOpen(false);
            break;
          }
          if (useLyricsStore.getState().open) useLyricsStore.getState().close();
          else if (queueOpenRef.current) setQueueOpen(false);
          else setDetailsOpen(false);
          break;
      }
    };

    const resetVolumeHold = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        volumeHoldRef.current = { key: null, repeatCount: 0, lastAt: 0 };
      }
    };

    window.addEventListener('keydown', handler);
    window.addEventListener('keyup', resetVolumeHold);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keyup', resetVolumeHold);
    };
    // Intentionally empty deps — handler reads all state via refs, registered exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="studio-shell flex flex-col h-screen relative overflow-hidden"
      style={{ isolation: 'isolate' }}
    >
      <CustomBackground />
      <Titlebar />
      <TrackContextMenu />
      <div className="flex flex-1 min-h-0 relative z-10" style={{ isolation: 'isolate' }}>
        <Sidebar collapsed={collapsed} toggleCollapsed={toggleCollapsed} />
        <main
          ref={mainRef}
          data-ui="main"
          className="studio-main flex-1 overflow-y-auto overflow-x-hidden min-w-0"
        >
          <ScrollReset target={mainRef} />
          <div key={location.pathname} className="page-enter min-h-full">
            <StableOutlet />
          </div>
        </main>
        {detailsOpen && (
          <NowPlayingPanel onOpenQueue={onQueueOpen} overlay onClose={closeDetails} />
        )}
      </div>
      <NowPlayingBar
        onQueueToggle={onQueueToggle}
        queueOpen={queueOpen}
        detailsOpen={detailsOpen}
        onDetailsToggle={toggleDetails}
      />
      {queueOpen && (
        <Suspense fallback={null}>
          <QueuePanel open={queueOpen} onClose={onQueueClose} />
        </Suspense>
      )}
      {lyricsOpen && (
        <Suspense fallback={null}>
          <LyricsPanel />
        </Suspense>
      )}
      <KeybindingsDialog open={kbOpen} onOpenChange={setKbOpen} />
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        onOpenQueue={onQueueOpen}
        onToggleSidebar={toggleCollapsed}
      />
    </div>
  );
});
