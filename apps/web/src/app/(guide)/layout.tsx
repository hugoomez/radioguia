import type { ReactNode } from 'react';
import { RouteTheme } from '@/components/providers';

/** Zona del guía: oscuro por defecto (BRIEFING §9.7). */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <RouteTheme theme="dark" />
      {children}
    </>
  );
}
