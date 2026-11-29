'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { crossFade } from '@/components/motion/presets';

/**
 * Cambia su contenido con un fundido de 220 ms cuando cambia `k` (el idioma): los textos del oyente se traducen
 * "en el sitio" al elegir idioma, antes incluso de pulsar el botón.
 */
export function Swap({ k, children, className }: { k: string; children: ReactNode; className?: string }) {
  return (
    <motion.span
      key={k}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={crossFade}
      className={className ?? 'inline'}
    >
      {children}
    </motion.span>
  );
}
