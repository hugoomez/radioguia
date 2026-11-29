'use client';

import { cn } from 'cn';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import { useMemo } from 'react';
import { qrLayout } from '@/components/motion/presets';

export type QrVariant = 'hero' | 'sheet' | 'corner';

/** Camino SVG de los módulos del QR (un rectángulo por racha horizontal: pocos nodos, nítido a cualquier tamaño). */
export function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  let d = '';
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (data[y * size + x]) {
        const start = x;
        while (x < size && data[y * size + x]) x++;
        d += `M${start} ${y}h${x - start}v1h${start - x}z`;
      } else x++;
    }
  }
  return { size, d };
}

/** "https://radioguia.app/l/OVIEDO" → "radioguia.app/l/OVIEDO". */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/**
 * QR del tour: siempre negro sobre blanco con marco blanco (también en oscuro, para que lo lea cualquier cámara),
 * el código en mono gigante con separación de letras y la URL corta. `layoutId` permite el viaje FLIP del
 * proyector (hero → esquina).
 */
export function QrPanel({
  joinCode,
  joinUrl,
  variant = 'sheet',
  layoutId,
  qrSize,
  className,
  testId,
}: {
  joinCode: string;
  joinUrl: string;
  variant?: QrVariant;
  layoutId?: string;
  /** Lado del QR en CSS (p. ej. "60vh"); por defecto según variante. */
  qrSize?: string;
  className?: string;
  testId?: string;
}) {
  const { size, d } = useMemo(() => qrPath(joinUrl), [joinUrl]);
  const side = qrSize ?? { hero: '60vh', sheet: 'min(72vw, 320px)', corner: '120px' }[variant];
  const pad = variant === 'corner' ? 2 : 4;
  return (
    <motion.figure
      layoutId={layoutId}
      transition={qrLayout}
      data-variant={variant}
      data-testid={testId}
      className={cn(
        'flex flex-col items-center',
        variant === 'hero' ? 'gap-6' : variant === 'sheet' ? 'gap-5' : 'gap-2',
        className,
      )}
    >
      <motion.div
        layout
        transition={qrLayout}
        className={cn('bg-white', variant === 'corner' ? 'rounded-sm p-2' : 'rounded-lg p-5')}
      >
        <svg
          role="img"
          aria-label={`Código QR para entrar al tour: ${shortUrl(joinUrl)}`}
          viewBox={`${-pad} ${-pad} ${size + pad * 2} ${size + pad * 2}`}
          style={{ width: side, height: side }}
          shapeRendering="crispEdges"
        >
          <rect x={-pad} y={-pad} width={size + pad * 2} height={size + pad * 2} fill="#fff" />
          <path d={d} fill="#000" />
        </svg>
      </motion.div>
      <motion.figcaption layout="position" transition={qrLayout} className="flex flex-col items-center gap-1">
        <span
          className={cn(
            'font-mono font-semibold tabular text-text',
            variant === 'hero' && 'text-[clamp(48px,11vw,96px)] leading-none tracking-[0.18em]',
            variant === 'sheet' && 'text-[44px] leading-none tracking-[0.16em]',
            variant === 'corner' && 'text-title tracking-[0.14em]',
          )}
        >
          {joinCode}
        </span>
        {variant !== 'corner' ? (
          <span className={cn('text-text-muted', variant === 'hero' ? 'text-title' : 'text-small')}>
            {shortUrl(joinUrl)}
          </span>
        ) : null}
      </motion.figcaption>
    </motion.figure>
  );
}
