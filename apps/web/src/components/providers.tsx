'use client';

import { MotionConfig } from 'motion/react';
import { ThemeProvider, useTheme } from 'next-themes';
import { type ReactNode, useEffect } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

type Theme = 'dark' | 'light';

/** ?theme=dark|light de la URL (revisión visual, DESIGN-SYSTEM §2.2). */
function queryTheme(): Theme | undefined {
  const t = new URLSearchParams(window.location.search).get('theme');
  return t === 'dark' || t === 'light' ? t : undefined;
}

/**
 * Mantiene `data-theme` en <html> mientras está montado, sin tocar el estado de React: si next-themes lo cambia
 * (al montar o por un cambio del sistema), se vuelve a poner. Cambiar el estado de la raíz durante la hidratación
 * hacía que React pintara dos veces un segmento que llegaba por streaming (e2e de humo, C01).
 */
function useForcedThemeAttr(theme: Theme | undefined, fallback: string | undefined) {
  useEffect(() => {
    if (!theme) return;
    const el = document.documentElement;
    const apply = () => {
      const want = queryTheme() ?? theme;
      if (el.getAttribute('data-theme') !== want) el.setAttribute('data-theme', want);
    };
    apply();
    const t = setTimeout(apply, 0); // después del efecto de next-themes (el padre), que se ejecuta tras el nuestro
    const mo = new MutationObserver(apply);
    mo.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      clearTimeout(t);
      mo.disconnect();
      const restore = queryTheme() ?? fallback;
      if (restore) el.setAttribute('data-theme', restore);
    };
  }, [theme, fallback]);
}

/**
 * Tema de una zona de la app: los layouts de guía, entrar/registro y proyector montan <RouteTheme theme="dark" />
 * (BRIEFING §9.7); el reproductor monta <RouteTheme theme="light" /> en modo sol. Sin él, el tema sigue al sistema.
 */
export function RouteTheme({ theme }: { theme: Theme }) {
  const { resolvedTheme } = useTheme();
  useForcedThemeAttr(theme, resolvedTheme);
  return null;
}

/** ?theme= en cualquier página. */
function QueryTheme() {
  useEffect(() => {
    const t = queryTheme();
    if (t) document.documentElement.setAttribute('data-theme', t);
  }, []);
  useForcedThemeAttr(typeof window === 'undefined' ? undefined : queryTheme(), undefined);
  return null;
}

/** Proveedores globales: tema (data-theme), movimiento reducido, tooltips y toasts. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryTheme />
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}
