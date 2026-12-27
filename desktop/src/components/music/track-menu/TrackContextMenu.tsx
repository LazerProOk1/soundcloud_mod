import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { type TrackMenuTarget, useTrackMenuStore } from '../../../stores/trackMenu';
import { FloatingPanel } from '../../layout/PanelGuard';
import { useLeaving } from '../../ui/useLeaving';
import { AddToPlaylistDialog } from '../AddToPlaylistDialog';
import { TrackMenuHeader } from './TrackMenuHeader';
import { TrackMenuItems } from './TrackMenuItems';

const EDGE = 8;

interface Placement {
  left: number;
  top: number;
  origin: string;
}

function place(x: number, y: number, w: number, h: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const flipX = x + w + EDGE > vw;
  const flipY = y + h + EDGE > vh;
  return {
    left: Math.max(EDGE, Math.min(flipX ? x - w : x, vw - w - EDGE)),
    top: Math.max(EDGE, Math.min(flipY ? y - h : y, vh - h - EDGE)),
    origin: `${flipX ? 'right' : 'left'} ${flipY ? 'bottom' : 'top'}`,
  };
}

function focusSibling(root: HTMLElement, step: 1 | -1 | 'first' | 'last') {
  const items = Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  if (items.length === 0) return;
  const current = items.indexOf(document.activeElement as HTMLElement);
  const next =
    step === 'first'
      ? 0
      : step === 'last'
        ? items.length - 1
        : current < 0
          ? step === 1
            ? 0
            : items.length - 1
          : (current + step + items.length) % items.length;
  items[next].focus({ preventScroll: true });
}

function MenuPanel({ target, open }: { target: TrackMenuTarget; open: boolean }) {
  const { t } = useTranslation();
  const blur = document.documentElement.classList.contains('no-glass') ? 0 : 24;
  const leaving = useLeaving<HTMLDivElement>(open);
  const { ref } = leaving.props;
  const [placement, setPlacement] = useState<Placement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setPlacement(place(target.x, target.y, el.offsetWidth, el.offsetHeight));
  }, [target.x, target.y, ref]);

  useEffect(() => {
    if (!placement) return;
    ref.current?.focus({ preventScroll: true });
  }, [placement, ref]);

  useEffect(() => {
    const close = useTrackMenuStore.getState().close;
    const outside = (e: Event) => !ref.current?.contains(e.target as Node);
    const onPointerDown = (e: PointerEvent) => {
      if (outside(e)) close();
    };
    const onScroll = (e: Event) => {
      if (outside(e)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const root = ref.current;
      if (!root) return;
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusSibling(root, 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusSibling(root, -1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        focusSibling(root, 'first');
      } else if (e.key === 'End') {
        e.preventDefault();
        focusSibling(root, 'last');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const active = document.activeElement;
        if (active instanceof HTMLElement && root.contains(active) && active !== root) {
          active.click();
        }
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, []);

  if (!leaving.there) return null;
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={t('trackMenu.menuLabel')}
      tabIndex={-1}
      // It starts to unfold once it is measured and has its place.
      data-state={placement ? leaving.props['data-state'] : undefined}
      data-up={placement?.origin.endsWith('bottom') || undefined}
      onContextMenu={(e) => e.preventDefault()}
      className="pop fixed z-[100] w-[264px] overflow-y-auto overflow-x-hidden rounded-[20px] p-2 outline-none select-none"
      style={
        {
          left: placement?.left ?? 0,
          top: placement?.top ?? 0,
          visibility: placement ? 'visible' : 'hidden',
          '--pop-origin': placement?.origin,
          maxHeight: `calc(100vh - ${EDGE * 2}px)`,
          border: '1px solid rgba(255,255,255,0.09)',
          background: `color-mix(in srgb, color-mix(in srgb, var(--cover-ink) 92%, #fff) ${blur > 0 ? 84 : 100}%, transparent)`,
          backdropFilter: blur > 0 ? `blur(${blur}px) saturate(1.6)` : undefined,
          WebkitBackdropFilter: blur > 0 ? `blur(${blur}px) saturate(1.6)` : undefined,
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
        } as React.CSSProperties
      }
    >
      <TrackMenuHeader track={target.track} />
      <div className="mx-2 mb-1 h-px bg-white/[0.06]" />
      <TrackMenuItems target={target} />
    </div>,
    document.body,
  );
}

function PlaylistDialogHost() {
  const urn = useTrackMenuStore((s) => s.playlistTrackUrn);
  const open = useTrackMenuStore((s) => s.playlistOpen);
  const trackUrns = useMemo(() => (urn ? [urn] : []), [urn]);

  if (!urn) return null;
  return (
    <AddToPlaylistDialog
      trackUrns={trackUrns}
      open={open}
      onOpenChange={(next) => {
        if (!next) useTrackMenuStore.getState().closePlaylistDialog();
      }}
    />
  );
}

export function TrackContextMenu() {
  const target = useTrackMenuStore((s) => s.target);
  // The menu that closes still shows the track it was opened for.
  const last = useRef(target);
  if (target) last.current = target;
  const shown = last.current;
  return (
    <>
      {shown && (
        <FloatingPanel
          key={`${shown.track.urn}:${shown.x}:${shown.y}`}
          name="track menu"
          open={target !== null}
          onClose={useTrackMenuStore.getState().close}
        >
          <MenuPanel target={shown} open={target !== null} />
        </FloatingPanel>
      )}
      <PlaylistDialogHost />
    </>
  );
}
