'use client';

import type { Lang } from '@radioguia/contracts';
import { type Locale, matchLocale, translator } from '@radioguia/i18n';
import { type ListenerActions, type ListenerState, useListenerSession } from '@radioguia/realtime-client';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useDocumentLang } from '@/components/document-lang';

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
 * cliente) no monta el hook, para no crear la sesión dos veces.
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

function Session({ code, initialLang, children }: { code: string; initialLang: Lang; children: ReactNode }) {
  const { state, actions } = useListenerSession({ joinCode: code, initialLang });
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
  const [startRequested, setStartRequested] = useState(false);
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
  return (
    <ListenerContext.Provider value={value}>
      {children}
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
