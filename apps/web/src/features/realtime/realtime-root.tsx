'use client';

import { type DriverKind, RealtimeProvider } from '@radioguia/realtime-client';
import type { ReactNode } from 'react';

/**
 * Driver de tiempo real de la app. Hasta que A entregue el driver de LiveKit (A09–A11) se usa siempre el simulado;
 * después: NEXT_PUBLIC_MOCK_REALTIME=1 → 'mock', si no → 'livekit'.
 */
export const REALTIME_DRIVER: DriverKind = 'mock';

export function RealtimeRoot({ children }: { children: ReactNode }) {
  return <RealtimeProvider driver={REALTIME_DRIVER}>{children}</RealtimeProvider>;
}
