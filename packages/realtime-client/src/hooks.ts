'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type * as Api from './api';
import type { GuideActions, GuideState, ListenerActions, ListenerState, ProjectorActions, ProjectorState } from './api';
import { LiveKitGuideBroadcast } from './livekit/guide';
import { LiveKitListenerSession } from './livekit/listener';
import { LiveKitProjectorFeed } from './livekit/projector';
import { INITIAL_GUIDE_STATE, MockGuideBroadcast } from './mock/guide';
import { INITIAL_LISTENER_STATE, MockListenerSession } from './mock/listener';
import { INITIAL_PROJECTOR_STATE, MockProjectorFeed } from './mock/projector';
import { readMockParams } from './mock/scenarios';
import { type RealtimeConfig, useRealtimeConfig } from './provider';

interface Session<S extends object, A> {
  store: { get(): S; subscribe(fn: (s: S) => void): () => void };
  actions: A;
  init(): Promise<void>;
  dispose(): void;
}

const notImplemented = {
  code: 'NOT_IMPLEMENTED',
  message: 'El driver de LiveKit todavía no está disponible (plan A, A09–A11)',
};

/** Crea la sesión en el cliente (useEffect): el primer render es igual en servidor y cliente. */
function useSession<S extends object, A extends object>(
  initial: S,
  create: (cfg: RealtimeConfig, mock: ReturnType<typeof readMockParams>) => Session<S, A> | null,
  createLive: ((cfg: RealtimeConfig) => Session<S, A>) | null,
  fallback: S,
  deps: unknown[],
): { state: S; actions: A } {
  const cfg = useRealtimeConfig();
  const [state, setState] = useState<S>(initial);
  const ref = useRef<Session<S, A> | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: las dependencias las decide cada hook
  useEffect(() => {
    const params = readMockParams();
    const session =
      cfg.driver === 'mock'
        ? create(cfg, { ...params, scenario: cfg.mockScenario ?? params.scenario })
        : (createLive?.(cfg) ?? null);
    if (!session) {
      setState(fallback);
      return;
    }
    ref.current = session;
    setState(session.store.get());
    const off = session.store.subscribe(setState);
    void session.init();
    return () => {
      off();
      session.dispose();
      ref.current = null;
    };
  }, [cfg.driver, cfg.mockScenario, ...deps]);

  const actions = useMemo(
    () =>
      new Proxy({} as A, {
        get:
          (_t, key) =>
          (...args: unknown[]) => {
            const fn = ref.current?.actions[key as keyof A] as ((...a: unknown[]) => unknown) | undefined;
            return fn ? fn(...args) : undefined;
          },
      }),
    [],
  );
  return { state, actions };
}

export const useListenerSession: typeof Api.useListenerSession = (o) =>
  useSession<ListenerState, ListenerActions>(
    { ...INITIAL_LISTENER_STATE, lang: o.initialLang ?? 'en' },
    (_cfg, mock) => new MockListenerSession({ joinCode: o.joinCode, initialLang: o.initialLang, ...mock }),
    () => new LiveKitListenerSession({ joinCode: o.joinCode, initialLang: o.initialLang }),
    { ...INITIAL_LISTENER_STATE, status: 'unsupported', error: notImplemented },
    [o.joinCode, o.initialLang],
  );

export const useGuideBroadcast: typeof Api.useGuideBroadcast = (o) =>
  useSession<GuideState, GuideActions>(
    INITIAL_GUIDE_STATE,
    (_cfg, mock) => new MockGuideBroadcast({ sessionId: o.sessionId, ...mock }),
    () => new LiveKitGuideBroadcast({ sessionId: o.sessionId }),
    { ...INITIAL_GUIDE_STATE, status: 'error', error: notImplemented },
    [o.sessionId],
  );

export const useProjectorFeed: typeof Api.useProjectorFeed = (o) =>
  useSession<ProjectorState, ProjectorActions>(
    INITIAL_PROJECTOR_STATE,
    (_cfg, mock) => new MockProjectorFeed({ sessionId: o.sessionId, ...mock }),
    () => new LiveKitProjectorFeed({ sessionId: o.sessionId, projectorKey: o.projectorKey }),
    { ...INITIAL_PROJECTOR_STATE, status: 'error', error: notImplemented },
    [o.sessionId, o.projectorKey],
  );
