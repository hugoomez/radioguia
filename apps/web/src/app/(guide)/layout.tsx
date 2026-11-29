import type { ReactNode } from 'react';
import { RouteTheme } from '@/components/providers';
import { GuideBroadcastProvider } from '@/features/guide/GuideBroadcast';

/**
 * Zona del guía: oscuro por defecto (BRIEFING §9.7) y la sesión de emisión compartida entre "Preparar emisión" y
 * la consola en directo.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <GuideBroadcastProvider>
      <RouteTheme theme="dark" />
      {children}
    </GuideBroadcastProvider>
  );
}
