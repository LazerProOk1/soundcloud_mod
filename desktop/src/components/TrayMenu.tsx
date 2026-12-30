import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useRef, useState } from 'react';
import type { IconName } from '../ice/index.js';
import { IceIcon } from './ui/IceIcon';
import { Sleeve } from './ui/Sleeve';
import './tray-menu.css';

/** Mirrors `TrayState` in `src-tauri/src/app/tray.rs`. */
interface TrayState {
  title: string | null;
  artist: string | null;
  artwork: string | null;
  playing: boolean;
  liked: boolean;
  play: string;
  pause: string;
  previous: string;
  next: string;
  like: string;
  unlike: string;
  open: string;
  quit: string;
  report: string;
}

const act = (id: string) => void invoke('tray_menu_action', { id });

const Row = ({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="tray-row">
    <IceIcon name={icon} size={18} className="text-white/65" />
    {label}
  </button>
);

/**
 * The tray popup: its own small window, so it can look like the app instead of a Win32 menu. The
 * cover lights it like it lights the mini player.
 */
export function TrayMenu() {
  const [s, setS] = useState<TrayState | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void invoke<TrayState>('tray_state').then(setS);
    const off = listen<TrayState>('tray-state', (e) => setS(e.payload));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && act('close');
    // The window is only hidden, never closed: the focus tells when it is on the screen.
    const offFocus = getCurrentWindow().onFocusChanged((e) => setOpen(e.payload));
    window.addEventListener('keydown', onKey);
    return () => {
      void off.then((f) => f());
      void offFocus.then((f) => f());
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // The window takes the size of its content.
  useEffect(() => {
    const el = ref.current;
    if (!el || !s) return;
    const report = () =>
      void invoke('tray_menu_size', { width: el.offsetWidth, height: el.offsetHeight });
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [s]);

  if (!s) return null;
  const round =
    'ui-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-full cursor-pointer';
  const step = `${round} text-white/85 hover:text-white`;
  return (
    <div ref={ref} className="tray-menu">
      <div className="tray-card" data-open={open || undefined}>
        {s.artwork && <img key={s.artwork} src={s.artwork} alt="" className="tray-light" />}
        {s.title ? (
          <>
            <div className="flex items-center gap-1 p-3 pb-0">
              <button
                type="button"
                onClick={() => act('show')}
                title={s.open}
                className="tray-song"
              >
                <span className="tray-cover">
                  {s.artwork ? <img src={s.artwork} alt="" /> : <Sleeve name={s.title} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] leading-tight font-bold tracking-[-0.02em]">
                    {s.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-white/75">
                    {s.artist}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={s.liked ? s.unlike : s.like}
                title={s.liked ? s.unlike : s.like}
                onClick={() => act('like')}
                className={s.liked ? `${round} text-[var(--color-accent)]` : step}
              >
                <IceIcon name="heart" size={20} solid={s.liked} />
              </button>
            </div>
            <div className="flex items-center justify-center gap-4 pt-1.5 pb-3">
              <button
                type="button"
                aria-label={s.previous}
                onClick={() => act('prev')}
                className={step}
              >
                <IceIcon name="prev" size={20} solid />
              </button>
              <button
                type="button"
                aria-label={s.playing ? s.pause : s.play}
                onClick={() => act('play_pause')}
                className="play-fab ui-primary flex h-12 w-12 items-center justify-center rounded-full cursor-pointer"
              >
                <IceIcon name={s.playing ? 'pause' : 'play'} size={23} solid />
              </button>
              <button
                type="button"
                aria-label={s.next}
                onClick={() => act('next')}
                className={step}
              >
                <IceIcon name="next" size={20} solid />
              </button>
            </div>
          </>
        ) : (
          <div className="p-1.5 pb-0">
            <Row icon="expand" label={s.open} onClick={() => act('show')} />
          </div>
        )}
        <div className={`p-1.5 ${s.title ? 'tray-foot' : 'pt-0'}`}>
          <Row icon="circle-alert" label={s.report} onClick={() => act('report')} />
          <Row icon="power" label={s.quit} onClick={() => act('quit')} />
        </div>
      </div>
    </div>
  );
}
