'use client';

import { type GuideActions, type GuideState, RealtimeProvider, useGuideBroadcast } from '@radioguia/realtime-client';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { realtimeDriver } from '@/features/realtime/realtime-root';

/** Información de la sesión creada en "Preparar emisión" que la consola sigue necesitando. */
export interface BroadcastInfo {
  sessionId: string;
  tourId: string;
  tourTitle: string;
  joinCode: string;
  joinUrl: string;
  projectorUrl: string;
}

interface Snapshot {
  info: BroadcastInfo | null;
  state: GuideState | null;
  actions: GuideActions | null;
}

/** Almacén mínimo (sin re-render de todo el layout): el host publica, las pantallas se suscriben. */
function createStore() {
  let snap: Snapshot = { info: null, state: null, actions: null };
  const subs = new Set<() => void>();
  return {
    get: () => snap,
    set: (patch: Partial<Snapshot>) => {
      snap = { ...snap, ...patch };
      for (const f of subs) f();
    },
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}
type Store = ReturnType<typeof createStore>;

const Ctx = createContext<{ store: Store; activate: (info: BroadcastInfo) => void } | null>(null);
const EMPTY: Snapshot = { info: null, state: null, actions: null };

/** Monta el hook del guía para la sesión activa y publica su estado en el almacén. */
function Host({ info, store }: { info: BroadcastInfo; store: Store }) {
  const { state, actions } = useGuideBroadcast({ sessionId: info.sessionId });
  useEffect(() => store.set({ state, actions }), [state, actions, store]);
  return null;
}

/**
 * Sesión de emisión del guía compartida por /app/tours/[id]/emitir y /app/directo/[id] (vive en el layout del
 * guía): la conexión, el micrófono y la comprobación previa sobreviven al paso a la consola en directo.
 */
export function GuideBroadcastProvider({ children }: { children: ReactNode }) {
  const store = useRef<Store>(createStore()).current;
  const [info, setInfo] = useState<BroadcastInfo | null>(null);
  const activate = useCallback(
    (next: BroadcastInfo) => {
      setInfo((cur) => (cur?.sessionId === next.sessionId ? cur : next));
      store.set({ info: next });
    },
    [store],
  );
  const value = useMemo(() => ({ store, activate }), [store, activate]);
  return (
    <Ctx.Provider value={value}>
      <RealtimeProvider driver={realtimeDriver('guide')}>
        {info ? <Host key={info.sessionId} info={info} store={store} /> : null}
        {children}
      </RealtimeProvider>
    </Ctx.Provider>
  );
}

/** Estado y acciones de la emisión activa (null hasta que el host los publica). */
export function useBroadcast(): Snapshot & { activate: (info: BroadcastInfo) => void } {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useBroadcast() fuera de <GuideBroadcastProvider>');
  const snap = useSyncExternalStore(ctx.store.subscribe, ctx.store.get, () => EMPTY);
  return { ...snap, activate: ctx.activate };
}
