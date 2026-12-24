import { loadCover } from './cover-image';

/** SoundCloud asks for at least 800 px a side. */
const SIDE = 1000;

function square() {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

const jpeg = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/jpeg', 0.92);

/** The part of a picture that its frame shows: `x`, `y` and `side` in the picture's own pixels. */
export function cropCover(img: HTMLImageElement, x: number, y: number, side: number): string {
  const { canvas, ctx } = square();
  ctx.drawImage(img, x, y, side, side, 0, 0, SIDE, SIDE);
  return jpeg(canvas);
}

/** One cover out of four; null when fewer can be read. */
export async function collage(urls: string[]): Promise<string | null> {
  const covers = (await Promise.all(urls.slice(0, 8).map(loadCover))).filter((c) => c !== null);
  if (covers.length < 4) return null;
  const { canvas, ctx } = square();
  const half = SIDE / 2;
  covers.slice(0, 4).forEach((cover, i) => {
    ctx.drawImage(cover, (i % 2) * half, Math.floor(i / 2) * half, half, half);
  });
  return jpeg(canvas);
}
