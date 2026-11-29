'use client';

import type { CaptionLine as Line } from '@radioguia/realtime-client';
import { useEffect, useRef } from 'react';

/**
 * Modo bolsillo: negro puro (#000, apaga los píxeles OLED) con solo la línea actual en #6B7785 a 24 px, sin
 * animaciones. Un toque (o cualquier tecla) lo quita. Recibe el foco al abrirse para que Escape funcione.
 */
export function PocketMode({
  line,
  onWake,
  hint = 'Toca para volver',
  label = 'Modo bolsillo. Toca para volver al reproductor',
}: {
  line: Line | null;
  onWake: () => void;
  hint?: string;
  label?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <button
      ref={ref}
      type="button"
      data-testid="pocket-mode"
      aria-label={label}
      onClick={onWake}
      onKeyDown={onWake}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col justify-center bg-[#000] px-6 text-left outline-none"
    >
      <p
        lang={line?.lang}
        className="max-w-[640px] text-[24px] leading-[32px]"
        style={{ color: '#6B7785' }}
        aria-hidden
      >
        {line?.text ?? ''}
      </p>
      <span className="absolute inset-x-0 bottom-10 text-center text-small" style={{ color: '#3A434D' }} aria-hidden>
        {hint}
      </span>
    </button>
  );
}
