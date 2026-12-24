import {
  Children,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  startTransition,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from '../../lib/icons';
import { useHorizontalWheel } from './useHorizontalWheel';
import { useScrollEdges } from './useScrollEdges';

interface HorizontalScrollProps {
  children: ReactNode;
  className?: string;
}

const DRAG_THRESHOLD = 6;
const PAGE_RATIO = 0.8;
/** As many cards as the widest window shows; the rest follow without holding up the page. */
const FIRST_CARDS = 10;

interface ScrollArrowProps {
  side: 'prev' | 'next';
  visible: boolean;
  label: string;
  onClick: () => void;
}

function ScrollArrow({ side, visible, label, onClick }: ScrollArrowProps) {
  const Icon = side === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      tabIndex={visible ? 0 : -1}
      onClick={onClick}
      className={`ui-float absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-white/80 shadow-[0_10px_30px_rgba(0,0,0,0.45)] transition-all duration-300 ease-[var(--ease-apple)] hover:text-white hover:brightness-125 active:scale-90 ${
        side === 'prev' ? 'left-2' : 'right-2'
      } ${
        visible
          ? 'pointer-events-none opacity-0 group-hover/hscroll:pointer-events-auto group-hover/hscroll:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100'
          : 'pointer-events-none opacity-0'
      }`}
    >
      <Icon size={18} />
    </button>
  );
}

export function HorizontalScroll({ children, className = '' }: HorizontalScrollProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    active: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    startScrollLeft: 0,
  });

  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => startTransition(() => setWhole(true)), 350);
    return () => clearTimeout(id);
  }, []);

  const { t } = useTranslation();
  const { canPrev, canNext, update } = useScrollEdges(ref);

  useHorizontalWheel(ref);

  const page = (direction: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({
      left: direction * el.clientWidth * PAGE_RATIO,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    return () => {
      document.body.style.removeProperty('user-select');
    };
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = ref.current;
    if (!el) return;

    dragStateRef.current = {
      active: true,
      dragging: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    document.body.style.userSelect = 'none';
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const drag = dragStateRef.current;
    if (!el || !drag.active || drag.pointerId !== e.pointerId) return;

    const deltaX = e.clientX - drag.startX;
    if (!drag.dragging && Math.abs(deltaX) > DRAG_THRESHOLD) {
      drag.dragging = true;
      el.setPointerCapture(drag.pointerId);
    }

    if (!drag.dragging) return;
    el.scrollLeft = drag.startScrollLeft - deltaX;
    e.preventDefault();
  };

  const stopDragging = (pointerId: number) => {
    const el = ref.current;
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== pointerId) return;

    if (el?.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);

    drag.active = false;
    window.setTimeout(() => {
      drag.dragging = false;
    }, 0);
    document.body.style.removeProperty('user-select');
  };

  return (
    <div className="group/hscroll relative min-w-0" onPointerEnter={update}>
      <div
        ref={ref}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => stopDragging(e.pointerId)}
        onPointerCancel={(e) => stopDragging(e.pointerId)}
        onClickCapture={(e) => {
          if (dragStateRef.current.dragging) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`flex gap-4 overflow-x-auto scrollbar-hide cursor-grab active:cursor-grabbing ${className}`}
        style={{
          // Room for the light and the shadow of a raised cover; the negative margin keeps the
          // layout, and the fade keeps the light from ending in a straight cut.
          paddingTop: 24,
          paddingBottom: 30,
          marginTop: -24,
          marginBottom: -30,
          maskImage: 'linear-gradient(transparent, #000 18px, #000 calc(100% - 18px), transparent)',
          paddingLeft: 10,
          paddingRight: 10,
          marginLeft: -4,
          marginRight: -4,
          contentVisibility: 'auto',
          containIntrinsicSize: '240px',
          touchAction: 'pan-y',
        }}
      >
        {whole ? children : Children.toArray(children).slice(0, FIRST_CARDS)}
      </div>
      <ScrollArrow
        side="prev"
        visible={canPrev}
        label={t('common.scrollPrev')}
        onClick={() => page(-1)}
      />
      <ScrollArrow
        side="next"
        visible={canNext}
        label={t('common.scrollNext')}
        onClick={() => page(1)}
      />
    </div>
  );
}
