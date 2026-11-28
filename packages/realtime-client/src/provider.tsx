'use client';

import { createContext, type ReactNode, useContext } from 'react';
import type { DriverKind, MockScenario, RealtimeProviderProps } from './api';

export interface RealtimeConfig {
  driver: DriverKind;
  /** Si no se da, el driver simulado lee ?mock= de la URL (por defecto 'demo'). */
  mockScenario: MockScenario | undefined;
}

const RealtimeContext = createContext<RealtimeConfig>({ driver: 'mock', mockScenario: undefined });

/** Elige el driver (livekit | mock) para los hooks que cuelgan de él. */
export function RealtimeProvider({ driver, mockScenario, children }: RealtimeProviderProps) {
  return <RealtimeContext.Provider value={{ driver, mockScenario }}>{children as ReactNode}</RealtimeContext.Provider>;
}

export function useRealtimeConfig(): RealtimeConfig {
  return useContext(RealtimeContext);
}
