'use client';

import { type DriverKind, RealtimeProvider } from '@radioguia/realtime-client';
import type { ReactNode } from 'react';

export type RealtimeArea = 'listener' | 'guide' | 'projector';

/**
 * Driver de tiempo real por zona. `NEXT_PUBLIC_MOCK_REALTIME=1` → siempre 'mock'. Si no, 'livekit' en las zonas
 * cuyo driver real ya entregó A (status/A.json: realtime.listener; guía y proyector cuando marque
 * realtime.guide / realtime.projector) y 'mock' en el resto (issue #35).
 */
const LIVEKIT_READY: Record<RealtimeArea, boolean> = { listener: true, guide: false, projector: false };

export function realtimeDriver(area: RealtimeArea): DriverKind {
  if (process.env.NEXT_PUBLIC_MOCK_REALTIME === '1') return 'mock';
  return LIVEKIT_READY[area] ? 'livekit' : 'mock';
}

/** @deprecated usa realtimeDriver(area); se mantiene para las pantallas provisionales. */
export const REALTIME_DRIVER: DriverKind = realtimeDriver('listener');

export function RealtimeRoot({ children, area = 'listener' }: { children: ReactNode; area?: RealtimeArea }) {
  return <RealtimeProvider driver={realtimeDriver(area)}>{children}</RealtimeProvider>;
}
