'use client';

import type { JoinInfo, Lang } from '@radioguia/contracts';
import { type Locale, matchLocale, translator } from '@radioguia/i18n';
import type { ListenerActions, ListenerState, ListenerStatus } from '@radioguia/realtime-client';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useDocumentLang } from '@/components/document-lang';
import type { ListenerSnapshot } from './RealtimeListener';

const LANG_KEY = 'rg.lang';
const ALL: readonly Lang[] = ['es', 'en', 'fr', 'de', 'it', 'pt'];
const isLang = (v: string | null | undefined): v is Lang => !!v && (ALL as readonly string[]).includes(v);

/** Preselección (§2.3 T1): ?lang > localStorage > navigator.language > 'en'. */
export function preferredLang(search: string, stored: string | null, navigatorLangs: readonly string[]): Lang {
  const q = new URLSearchParams(search).get('lang');
  if (isLang(q)) return q;
  if (isLang(stored)) return stored;
  for (const tag of navigatorLangs) {
    const m = matchLocale(tag);
    if (m) return m;
  }
  return 'en';
}

interface ListenerContextValue {
  code: string;
  state: ListenerState;
  actions: ListenerActions;
  /** Textos en el idioma del oyente. */
  t: ReturnType<typeof translator>;
  /** Elige idioma (lo guarda y, si la sesión ya existe, cambia de pista). */
  chooseLang: (lang: Lang) => void;
  /** Empieza a escuchar (llamar en el gesto del usuario). */
  start: () => void;
  /** true desde que el oyente pulsó "Empezar a escuchar" en esta visita. */
  startRequested: boolean;
  /** URL de otra pantalla del oyente conservando ?mock, ?speed, ?theme… */
  href: (path: '' | '/escuchar') => string;
}

const ListenerContext = createContext<ListenerContextValue | null>(null);

export function useListener(): ListenerContextValue {
  const v = useContext(ListenerContext);
  if (!v) throw new Error('useListener() fuera de <ListenerSession>');
  return v;
}

/**
 * Sesión del oyente compartida por /l/[code] y /l/[code]/escuchar (vive en el layout, así que el audio y los
 * subtítulos sobreviven a la navegación entre las dos pantallas). Hasta saber el idioma preferido (solo en el
 * cliente) no monta nada. El tiempo real (y LiveKit) se carga aparte con import(): ver useRealtimeModule.
 */
export function ListenerSession({
  code,
  fallback,
  children,
}: {
  code: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const [initialLang, setInitialLang] = useState<Lang | null>(null);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(LANG_KEY);
    } catch {}
    setInitialLang(preferredLang(window.location.search, stored, navigator.languages ?? [navigator.language]));
  }, []);
  if (!initialLang) return <>{fallback}</>;
  return (
    <Session code={code} initialLang={initialLang}>
      {children}
    </Session>
  );
}

const BASE_STATE: ListenerState = {
  status: 'loading',
  lang: 'en',
  joinInfo: null,
  current: null,
  history: [],
  langStatus: null,
  session: null,
  lagMs: null,
  audio: { playing: false, volume: 0.8, originalBackground: false, usingOriginal: false },
  wakeLock: 'released',
  reconnectAttempt: 0,
  error: null,
};

/** Estado de la entrada antes de cargar el tiempo real, a partir de GET /api/v1/join/:code. */
export function statusFromJoin(info: JoinInfo | null, httpStatus: number | null): ListenerStatus {
  if (typeof window !== 'undefined' && !('RTCPeerConnection' in window)) return 'unsupported';
  if (httpStatus === 404) return 'not_found';
  if (httpStatus === 0) return 'offline';
  if (httpStatus != null && httpStatus >= 500) return 'offline';
  if (!info) return 'loading';
  if (info.state === 'scheduled') return 'scheduled';
  if (info.state === 'ended' || info.state === 'failed') return 'ended';
  return 'ready';
}

/** Ya en el reproductor o en modo simulado, el tiempo real se carga enseguida; si no, cuando la página está pintada. */
function useRealtimeModule() {
  const [mod, setMod] = useState<typeof import('./RealtimeListener') | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void import('./RealtimeListener').then((m) => {
        if (alive) setMod(() => m);
      });
    const eager = process.env.NEXT_PUBLIC_MOCK_REALTIME === '1' || window.location.pathname.endsWith('/escuchar');
    if (eager) load();
    else {
      const idle = () =>
        'requestIdleCallback' in window ? window.requestIdleCallback(load, { timeout: 1500 }) : setTimeout(load, 300);
      if (document.readyState === 'complete') idle();
      else window.addEventListener('load', idle, { once: true });
    }
    return () => {
      alive = false;
    };
  }, []);
  return mod;
}

/** Información del tour por HTTP mientras no hay sesión de tiempo real (sin zod ni LiveKit en el JS inicial). */
function useJoinInfo(code: string, skip: boolean) {
  const [res, setRes] = useState<{ info: JoinInfo | null; http: number | null }>({ info: null, http: null });
  useEffect(() => {
    if (skip) return;
    let alive = true;
    fetch(`/api/v1/join/${encodeURIComponent(code)}`)
      .then(async (r) => {
        if (!alive) return;
        setRes(r.ok ? { info: (await r.json()) as JoinInfo, http: r.status } : { info: null, http: r.status });
      })
      .catch(() => alive && setRes({ info: null, http: 0 }));
    return () => {
      alive = false;
    };
  }, [code, skip]);
  return res;
}

function Session({ code, initialLang, children }: { code: string; initialLang: Lang; children: ReactNode }) {
  const mod = useRealtimeModule();
  const [snap, setSnap] = useState<ListenerSnapshot | null>(null);
  const [preLang, setPreLang] = useState<Lang>(initialLang);
  const [startRequested, setStartRequested] = useState(false);
  const pendingStart = useRef(false);
  const pre = useJoinInfo(code, process.env.NEXT_PUBLIC_MOCK_REALTIME === '1' || !!snap);

  // Antes de cargar el tiempo real: estado sintético y acciones que se guardan para después.
  const preActions = useMemo<ListenerActions>(
    () => ({
      start: async () => {
        pendingStart.current = true;
      },
      setLang: async (l) => setPreLang(l),
      setVolume: () => {},
      setOriginalBackground: () => {},
      pauseLocal: () => {},
      resumeLocal: async () => {},
      flag: () => {},
      leave: async () => {},
    }),
    [],
  );
  const state: ListenerState = snap?.state ?? {
    ...BASE_STATE,
    lang: preLang,
    joinInfo: pre.info,
    status: statusFromJoin(pre.info, pre.http),
  };
  const actions = snap?.actions ?? preActions;

  // Si se pulsó "Empezar a escuchar" antes de que cargara el tiempo real, se empieza al llegar.
  useEffect(() => {
    if (snap && pendingStart.current) {
      pendingStart.current = false;
      void snap.actions.start();
    }
  }, [snap]);

  const lang = state.lang;
  useDocumentLang(lang);

  // Si el idioma preferido no está en este tour, el primero de destino disponible (o español).
  const available = state.joinInfo?.langs;
  useEffect(() => {
    if (!available?.length || available.includes(lang)) return;
    void actions.setLang(available.find((l) => l !== 'es') ?? 'es');
  }, [available, lang, actions]);

  const chooseLang = useCallback(
    (l: Lang) => {
      try {
        localStorage.setItem(LANG_KEY, l);
      } catch {}
      void actions.setLang(l);
    },
    [actions],
  );
  const start = useCallback(() => {
    setStartRequested(true);
    void actions.start();
  }, [actions]);
  const href = useCallback(
    (path: '' | '/escuchar') => `/l/${encodeURIComponent(code)}${path}${window.location.search}`,
    [code],
  );
  const value = useMemo<ListenerContextValue>(
    () => ({ code, state, actions, t: translator(lang as Locale), chooseLang, href, start, startRequested }),
    [code, state, actions, lang, chooseLang, href, start, startRequested],
  );
  const RT = mod?.RealtimeListener;
  return (
    <ListenerContext.Provider value={value}>
      {children}
      {RT ? <RT code={code} initialLang={preLang} onChange={setSnap} /> : null}
      <E2eProbe state={state} />
    </ListenerContext.Provider>
  );
}

/**
 * Estado legible por las pruebas sin depender del diseño (oculto). Mantiene los selectores que usa el e2e de
 * humo de la fase común (`listener-status`, `current-caption`).
 */
function E2eProbe({ state }: { state: ListenerState }) {
  return (
    <div hidden data-e2e-probe>
      <span data-testid="listener-status">{state.status}</span>
      <span data-testid="current-caption">{state.current?.text ?? '—'}</span>
      <span data-testid="listener-lang">{state.lang}</span>
    </div>
  );
}
