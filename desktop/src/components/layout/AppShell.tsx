import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { getCurrentTime, getDuration, handlePrev, seek } from '../../lib/audio';
import { getWallpaperUrl } from '../../lib/cache';
import { landCover, watchCovers } from '../../lib/cover-flight';
import { tiltCovers } from '../../lib/cover-tilt';
import { useVoiceAhead } from '../../lib/lyrics-voice';
import { enterPage } from '../../lib/page-motion';
import { isMac } from '../../lib/platform';
import { useLyricsPrefetch } from '../../lib/useLyricsPrefetch';
import { toggleWindowFullscreen } from '../../lib/window';
import { useLyricsStore } from '../../stores/lyrics';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { AppErrorBoundary, PageCrash } from '../AppErrorBoundary';
import { DynamicBackground } from '../DynamicBackground/DynamicBackground';
import { LikeSender } from '../music/LikeSender';
import { TrackContextMenu } from '../music/track-menu/TrackContextMenu';
import { Sheet } from '../ui/Sheet';
import { CommandPalette } from './CommandPalette';
import { NowPlayingBar, NowPlayingBarCrash } from './NowPlayingBar';
import { NowPlayingPanel } from './NowPlayingPanel';
import { FloatingPanel, PanelCrash, StandingPanel } from './PanelGuard';
import { ScrollReset } from './ScrollReset';
import { Sidebar } from './Sidebar';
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
  <kbd className="bar-control inline-flex h-7 min-w-7 items-center justify-center rounded-[8px] px-2 font-[inherit] text-[13px] font-medium text-white">
    {children}
  </kbd>
);

const KeybindingsDialog = React.memo(
  ({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) => {
    const { t } = useTranslation();
    return (
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={t('kb.title')}
        desc={`${isMac() ? '⌘' : 'Ctrl'} + / ${t('kb.toToggle')}`}
        width={760}
      >
        <div className="grid gap-x-10 gap-y-7 min-[760px]:grid-cols-2">
          {(['playback', 'navigation', 'panels'] as const).map((group) => (
            <div key={group} className={group === 'playback' ? 'row-span-2' : undefined}>
              <h3 className="mb-2 text-[15px] font-semibold text-white">{t(groupLabels[group])}</h3>
              {keybindings
                .filter((bind) => bind.group === group)
                .map((bind) => (
                  <div key={bind.key} className="flex h-10 items-center justify-between gap-4">
                    <span className="text-[14px] text-white/75">{t(bind.label)}</span>
                    <span className="flex items-center gap-1">
                      {bind.display.split(' ').map((part) => (
                        <KeyCap key={part}>{part}</KeyCap>
                      ))}
                    </span>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </Sheet>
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

/** My Wave shows the playing cover itself, and the settings need the room. */
const WIDE_PAGES = ['/home', '/settings'];

export const AppShell = React.memo(() => {
  const mainRef = useRef<HTMLElement>(null);
  useLyricsPrefetch();
  useVoiceAhead();

  const [queueOpen, setQueueOpen] = useState(false);
  const [kbOpen, setKbOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const lyricsOpen = useLyricsStore((s) => s.open);
  const closeLyrics = useLyricsStore((s) => s.close);
  const seen = useRef({ queue: false, lyrics: false });
  seen.current.queue ||= queueOpen;
  seen.current.lyrics ||= lyricsOpen;
  const volumeHoldRef = useRef<{ key: string | null; repeatCount: number; lastAt: number }>({
    key: null,
    repeatCount: 0,
    lastAt: 0,
  });
  const onQueueToggle = useCallback(() => setQueueOpen((v) => !v), []);
  const onQueueClose = useCallback(() => setQueueOpen(false), []);
  const onQueueOpen = useCallback(() => setQueueOpen(true), []);
  const nowPlayingPanel = useSettingsStore((s) => s.nowPlayingPanel);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(watchCovers, []);
  useEffect(tiltCovers, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page is the only reason to run
  useLayoutEffect(() => landCover(), [pathname]);
  const navigation = useNavigationType();
  const opened = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a page comes in once, when it is opened
  useLayoutEffect(() => {
    const back = opened.current && navigation === 'POP';
    opened.current = true;
    return mainRef.current ? enterPage(mainRef.current, back) : undefined;
  }, [pathname]);

  // Keep mutable refs so the keydown handler is registered exactly once and never re-added.
  const navigateRef = useRef(navigate);
  const queueOpenRef = useRef(queueOpen);
  const kbOpenRef = useRef(kbOpen);
  const commandPaletteOpenRef = useRef(commandPaletteOpen);
  navigateRef.current = navigate;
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
      // A menu or a song that is being moved has taken it. The volume slider leaves its keys to us.
      const onSlider = e.target instanceof Element && e.target.closest('[role="slider"]');
      if (e.defaultPrevented && !onSlider) return;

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
          if (!player.wave) player.toggleShuffle();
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
          useSettingsStore.getState().toggleSidebar();
          break;
        case 'Escape':
          // An open menu or dialog has taken it.
          if (e.defaultPrevented) break;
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
      className="flex flex-col h-screen relative overflow-hidden"
      style={{ isolation: 'isolate' }}
    >
      <AppErrorBoundary instead={() => null}>
        <DynamicBackground />
        <CustomBackground />
      </AppErrorBoundary>
      <Titlebar />
      <TrackContextMenu />
      <LikeSender />
      <div className="flex flex-1 min-h-0 relative z-10" style={{ isolation: 'isolate' }}>
        <StandingPanel
          instead={(retry) => (
            <div data-ui="sidebar" className="flex w-[264px] shrink-0 flex-col gap-4 p-4">
              <PanelCrash name="sidebar" onRetry={retry} />
            </div>
          )}
        >
          <Sidebar />
        </StandingPanel>
        <main
          ref={mainRef}
          data-ui="main"
          className="flex-1 overflow-y-auto overflow-x-hidden min-w-0"
        >
          <ScrollReset target={mainRef} />
          <div key={pathname} className="page-enter min-h-full">
            <AppErrorBoundary instead={(retry) => <PageCrash onRetry={retry} />}>
              <StableOutlet />
            </AppErrorBoundary>
          </div>
        </main>
        {nowPlayingPanel && !WIDE_PAGES.includes(pathname) && (
          <StandingPanel
            instead={(retry) => (
              <aside
                data-ui="now-playing"
                className="mr-2 hidden w-[290px] shrink-0 flex-col gap-4 p-4 lg:flex xl:w-[340px]"
              >
                <PanelCrash name="now playing" onRetry={retry} />
              </aside>
            )}
          >
            <NowPlayingPanel onOpenQueue={onQueueOpen} />
          </StandingPanel>
        )}
      </div>
      <StandingPanel instead={(retry) => <NowPlayingBarCrash onRetry={retry} />}>
        <NowPlayingBar onQueueToggle={onQueueToggle} queueOpen={queueOpen} />
      </StandingPanel>
      {/* Loaded when first opened, then kept: a panel plays its own closing. */}
      {(queueOpen || seen.current.queue) && (
        <FloatingPanel name="queue" open={queueOpen} onClose={onQueueClose}>
          <Suspense fallback={null}>
            <QueuePanel open={queueOpen} onClose={onQueueClose} />
          </Suspense>
        </FloatingPanel>
      )}
      {(lyricsOpen || seen.current.lyrics) && (
        <FloatingPanel name="lyrics" open={lyricsOpen} onClose={closeLyrics}>
          <Suspense fallback={null}>
            <LyricsPanel />
          </Suspense>
        </FloatingPanel>
      )}
      <KeybindingsDialog open={kbOpen} onOpenChange={setKbOpen} />
      <FloatingPanel
        name="command palette"
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      >
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          onOpenQueue={onQueueOpen}
        />
      </FloatingPanel>
    </div>
  );
});
