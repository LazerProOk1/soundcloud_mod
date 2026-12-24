import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Minus, Plus } from '../../lib/icons';
import { cropCover } from '../../lib/playlist-cover';
import { Button } from '../ui/Button';
import { RANGE_CLS } from '../ui/rangeClass';
import { Sheet } from '../ui/Sheet';

const FRAME = 380;
const MAX_ZOOM = 4;

/** Chooses the square of a picture that becomes the cover: drag to move it, wheel to come closer. */
export function CoverCrop({
  file,
  onDone,
  onClose,
}: {
  file: File;
  onDone: (cover: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  /** The centre of the frame in shares of the picture, and how close it is. */
  const [view, setView] = useState({ x: 0.5, y: 0.5, zoom: 1 });
  const grabbed = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const failed = useRef(() => {});
  failed.current = () => {
    toast.error(t('playlist.coverUnreadable'));
    onClose();
  };

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.onload = () => setImg(picture);
    picture.onerror = () => failed.current();
    picture.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const width = img?.naturalWidth ?? 1;
  const height = img?.naturalHeight ?? 1;
  const side = Math.min(width, height) / view.zoom;
  /** Screen pixels per pixel of the picture. */
  const scale = FRAME / side;
  const move = (next: { x: number; y: number; zoom: number }) => {
    const half = Math.min(width, height) / next.zoom / 2;
    const keep = (at: number, size: number) => Math.min(1 - half / size, Math.max(half / size, at));
    setView({ zoom: next.zoom, x: keep(next.x, width), y: keep(next.y, height) });
  };
  const zoomTo = (zoom: number) => move({ ...view, zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) });

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('playlist.coverCrop')}
      desc={t('playlist.coverCropHint')}
      width={FRAME + 56}
      footer={
        <>
          <Button kind="quiet" className="-ml-3 px-3" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            kind="main"
            className="px-5"
            disabled={!img}
            onClick={() =>
              img &&
              onDone(cropCover(img, view.x * width - side / 2, view.y * height - side / 2, side))
            }
          >
            {t('playlist.coverUse')}
          </Button>
        </>
      }
    >
      <div
        className="cover-crop"
        style={{ height: FRAME }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          grabbed.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
        }}
        onPointerMove={(e) => {
          const from = grabbed.current;
          if (!from) return;
          move({
            ...view,
            x: from.x - (e.clientX - from.px) / scale / width,
            y: from.y - (e.clientY - from.py) / scale / height,
          });
        }}
        onPointerUp={() => {
          grabbed.current = null;
        }}
        onWheel={(e) => zoomTo(view.zoom * Math.exp(-e.deltaY / 400))}
      >
        {img && (
          <img
            src={img.src}
            alt=""
            draggable={false}
            style={{
              width: width * scale,
              height: height * scale,
              translate: `${FRAME / 2 - view.x * width * scale}px ${FRAME / 2 - view.y * height * scale}px`,
            }}
          />
        )}
      </div>
      <div className="mt-5 flex items-center gap-3.5 text-white/60">
        <Minus size={16} />
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={view.zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          aria-label={t('playlist.coverZoom')}
          className={RANGE_CLS}
        />
        <Plus size={16} />
      </div>
    </Sheet>
  );
}
