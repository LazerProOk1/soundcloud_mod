import QRCodeStyling, { type Options } from 'qr-code-styling';
import React, { useEffect, useMemo, useRef } from 'react';
import './qr-code.css';

const INK = '#17121c';
const EDGE = 26;

/**
 * Dark dots on white paper: cameras read that at once, and a light code on glass often not at all.
 * The line around the paper is the time the code has left.
 */
export const QrCode = React.memo(function QrCode({
  payload,
  size,
  left,
}: {
  payload: string;
  size: number;
  /** Time left, 1 to 0. */
  left: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const qr = useRef<QRCodeStyling | null>(null);
  const options = useMemo<Options>(
    () => ({
      width: size,
      height: size,
      type: 'canvas',
      data: payload,
      margin: 0,
      image: '/app-icon.webp',
      imageOptions: { margin: 5, imageSize: 0.32, hideBackgroundDots: true },
      qrOptions: { errorCorrectionLevel: 'Q' },
      backgroundOptions: { color: '#ffffff' },
      dotsOptions: { type: 'extra-rounded', color: INK },
      cornersSquareOptions: { type: 'extra-rounded', color: INK },
      cornersDotOptions: { type: 'dot', color: INK },
    }),
    [payload, size],
  );

  useEffect(() => {
    if (!ref.current) return;
    if (qr.current) qr.current.update(options);
    else {
      qr.current = new QRCodeStyling(options);
      qr.current.append(ref.current);
    }
  }, [options]);

  const box = size + EDGE * 2;
  return (
    <div className="qr" style={{ width: box, height: box }}>
      <svg viewBox={`0 0 ${box} ${box}`} aria-hidden="true">
        <rect
          x="2"
          y="2"
          width={box - 4}
          height={box - 4}
          rx="30"
          pathLength="1"
          strokeDasharray={`${left} 1`}
        />
      </svg>
      <div ref={ref} />
    </div>
  );
});
