'use client';

import { MotionConfig } from 'motion/react';
import { ThemeProvider } from 'next-themes';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

type Theme = 'dark' | 'light';
const RouteThemeContext = createContext<(t: Theme | undefined) => void>(() => {});

/**
 * Tema por defecto de una zona de la app: los layouts de guía, entrar/registro y proyector montan
 * <RouteTheme theme="dark" /> (BRIEFING §9.7). Sin él, el tema sigue al sistema.
 */
export function RouteTheme({ theme }: { theme: Theme }) {
  const set = useContext(RouteThemeContext);
  useEffect(() => {
    set(theme);
    return () => set(undefined);
  }, [set, theme]);
  return null;
}

/** ?theme=dark|light fuerza el tema sin guardarlo (revisión visual, DESIGN-SYSTEM §2.2). */
function readQueryTheme(): Theme | undefined {
  const t = new URLSearchParams(window.location.search).get('theme');
  return t === 'dark' || t === 'light' ? t : undefined;
}

/** Proveedores globales: tema (data-theme), movimiento reducido, tooltips y toasts. */
export function Providers({ children }: { children: ReactNode }) {
  const [routeTheme, setRouteTheme] = useState<Theme | undefined>(undefined);
  const [queryTheme, setQueryTheme] = useState<Theme | undefined>(undefined);
  useEffect(() => setQueryTheme(readQueryTheme()), []);
  return (
    <ThemeProvider
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      forcedTheme={queryTheme ?? routeTheme}
    >
      <RouteThemeContext.Provider value={setRouteTheme}>
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            {children}
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </RouteThemeContext.Provider>
    </ThemeProvider>
  );
}
