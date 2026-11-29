// Presets de movimiento de Radioguía: BRIEFING §9.6 / DESIGN-SYSTEM §6. Solo transform y opacity.
// Con prefers-reduced-motion, <MotionConfig reducedMotion="user"> (Providers) anula los desplazamientos,
// y los componentes que hacen bucles (pulsos, latidos) consultan useReducedMotion() para no arrancarlos.
import type { Transition, Variants } from 'motion/react';

export const EASE = [0.2, 0.8, 0.2, 1] as const;
export const DUR = { fast: 0.12, base: 0.22, slow: 0.6 } as const;

/** Entrada de pantalla: fade + 8 px hacia arriba, escalonado 40 ms por bloque. */
export const screenEnter = (i = 0): Transition => ({ duration: DUR.base, ease: EASE, delay: i * 0.04 });
export const screenEnterVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: (i = 0) => ({ opacity: 1, y: 0, transition: screenEnter(i) }),
};

/** Palabra nueva de subtítulo: opacidad 0→1 + y 2→0, 120 ms escalonado 20 ms. */
export const wordEnter = (i = 0): Transition => ({ duration: DUR.fast, ease: EASE, delay: i * 0.02 });
export const wordEnterVariants: Variants = {
  hidden: { opacity: 0, y: 2 },
  shown: (i = 0) => ({ opacity: 1, y: 0, transition: wordEnter(i) }),
};

/** Parcial → final: el color se asienta en 220 ms (transición CSS de color, no de layout). */
export const settle: Transition = { duration: DUR.base, ease: EASE };

/** Nuevo oyente: spring ~500 ms. */
export const listenerSpring: Transition = { type: 'spring', stiffness: 400, damping: 32 };

/** QR del proyector a la esquina: layout (FLIP) 600 ms. */
export const qrLayout: Transition = { layout: { duration: DUR.slow, ease: EASE } };

/** Pulso de LiveDot: 1,6 s en bucle. */
export const livePulse: Transition = { duration: 1.6, repeat: Number.POSITIVE_INFINITY, ease: 'easeOut' };

/** Cambio de idioma: cross-fade 220 ms con AnimatePresence. */
export const crossFade: Transition = { duration: DUR.base, ease: EASE };
export const crossFadeVariants: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: crossFade },
  exit: { opacity: 0, transition: crossFade },
};

/** Resumen: tarjetas escalonadas 80 ms (1,2 s en total con el NumberTicker). */
export const summaryCard = (i = 0): Transition => ({ duration: DUR.base, ease: EASE, delay: i * 0.08 });

/** Con movimiento reducido: solo opacidad ≤ 120 ms. */
export const reducedFade: Transition = { duration: DUR.fast };
