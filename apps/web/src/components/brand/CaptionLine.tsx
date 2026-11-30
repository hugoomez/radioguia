'use client';

import type { CaptionLine as Line } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { FastForward } from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useEffect, useRef } from 'react';
import { wordEnter } from '@/components/motion/presets';

/**
 * Una línea de subtítulo palabra a palabra. Cada palabra es un <span> con clave (seq, posición): cuando llega un
 * parcial más largo, las palabras ya pintadas conservan su nodo y no se reaniman; solo entran las nuevas
 * (opacidad + 2 px, 120 ms, escalonadas 20 ms). La actual se lee siempre: parcial en --text al 78 %, final en --text
 * (se asienta en 220 ms); las anteriores en --text-muted. `skipped`: cursiva con icono de avance rápido (el audio se saltó por retraso).
 * `animate={false}` pinta sin animación (backfill, historial, modo bolsillo).
 */
export const CaptionLine = memo(function CaptionLine({
  line,
  animate = true,
  history = false,
  className,
}: {
  line: Line;
  animate?: boolean;
  /** Línea anterior (no la actual): siempre en --text-muted para que la actual destaque aunque sea parcial. */
  history?: boolean;
  className?: string;
}) {
  const words = line.text.split(/\s+/).filter(Boolean);
  // Cuántas palabras de esta línea ya estaban pintadas en el render anterior (para escalonar solo las nuevas).
  const painted = useRef<{ seq: number; count: number }>({ seq: -1, count: 0 });
  const firstNew = painted.current.seq === line.seq ? painted.current.count : 0;
  useEffect(() => {
    painted.current = { seq: line.seq, count: words.length };
  });
  const final = line.kind === 'final';
  return (
    <p
      lang={line.lang}
      data-kind={line.kind}
      data-seq={line.seq}
      className={cn(
        // C20: compuestos alemanes y URLs dictadas no se salen de la columna; con `lang` puesto se parten con guion.
        'hyphens-auto wrap-break-word transition-colors duration-(--dur) ease-signal',
        history ? 'text-text-muted' : final ? 'text-text' : 'text-text/78',
        line.skipped && 'italic',
        className,
      )}
    >
      {line.skipped ? (
        <FastForward aria-label="Saltado" className="mr-2 inline size-[0.8em] align-baseline text-text-muted" />
      ) : null}
      {words.map((w, i) => (
        <motion.span
          // biome-ignore lint/suspicious/noArrayIndexKey: la posición de la palabra en la línea ES su identidad
          key={`${line.seq}-${i}`}
          className="inline-block max-w-full whitespace-pre-wrap"
          initial={animate ? { opacity: 0, y: 2 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={wordEnter(Math.max(0, i - firstNew))}
        >
          {i < words.length - 1 ? `${w} ` : w}
        </motion.span>
      ))}
    </p>
  );
});
