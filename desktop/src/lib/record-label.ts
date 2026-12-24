/** The paper in the middle of the record: the mark of the app and what is printed around it. */

const BARS = [
  [21, 80],
  [95, 120],
  [169, 155],
  [243, 185],
  [317, 200],
];
const CLOUD =
  'M380 390 L380 110 Q383 62 429 52 Q465 44 491 72 Q507 36 547 28 Q611 16 651 62 Q691 96 683 152 Q721 160 735 196 Q755 248 725 296 Q695 344 643 352 Z';

/** Words along a circle, read from outside. */
function around(
  ink: CanvasRenderingContext2D,
  words: string,
  { radius, middle, gap }: { radius: number; middle: number; gap: number },
) {
  const letters = [...words].map((letter) => ({ letter, wide: ink.measureText(letter).width }));
  const whole = letters.reduce((sum, { wide }) => sum + wide + gap, -gap);
  let along = -whole / 2;
  for (const { letter, wide } of letters) {
    ink.save();
    ink.rotate(middle + (along + wide / 2) / radius);
    ink.fillText(letter, 0, -radius);
    ink.restore();
    along += wide + gap;
  }
}

/** `bare` leaves the middle empty: in the window of the disk image the icon of the app lies there. */
export function recordLabel(
  size: number,
  { font, bare = false }: { font: string; bare?: boolean },
) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ink = canvas.getContext('2d');
  if (!ink) return canvas;
  ink.scale(size / 1000, size / 1000);
  ink.fillStyle = '#ff5a0a';
  ink.fillRect(0, 0, 1000, 1000);
  ink.translate(500, 500);
  ink.fillStyle = '#0d0808';
  ink.strokeStyle = '#0d0808';

  if (!bare) {
    ink.save();
    ink.translate(-172, -318);
    ink.scale(0.46, 0.46);
    for (const [x, height] of BARS) {
      ink.beginPath();
      ink.ellipse(x, 200, 22, height, 0, 0, Math.PI * 2);
      ink.fill();
    }
    ink.fill(new Path2D(CLOUD));
    ink.restore();
  }

  ink.textAlign = 'center';
  ink.textBaseline = 'alphabetic';
  ink.font = `800 118px ${font}`;
  if (!bare) ink.fillText('Mod', 0, 232);
  ink.lineWidth = 3;
  ink.beginPath();
  ink.arc(0, 0, 462, 0, Math.PI * 2);
  ink.stroke();
  ink.font = `650 31px ${font}`;
  around(ink, 'SoundCloud Mod', { radius: 414, middle: 0, gap: 3 });
  around(ink, '33⅓', { radius: 414, middle: (Math.PI * 2) / 3, gap: 3 });
  around(ink, 'A', { radius: 414, middle: (-Math.PI * 2) / 3, gap: 3 });
  return canvas;
}
