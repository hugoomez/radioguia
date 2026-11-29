'use client';

import { ApiError } from '@radioguia/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { getApiClient } from '@/lib/api-client';

export type Load<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ok'; data: T };

/**
 * Carga datos de la API para una pantalla del guía. Si la API responde 401, lleva a /entrar?next=<ruta actual>.
 * `reload()` vuelve a pedirlos (botón "Reintentar").
 */
export function useApi<T>(fetcher: (api: ReturnType<typeof getApiClient>) => Promise<T>, deps: unknown[] = []) {
  const router = useRouter();
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const [n, setN] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps las decide quien llama
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    fetcher(getApiClient())
      .then((data) => alive && setState({ status: 'ok', data }))
      .catch((error) => {
        if (!alive) return;
        if (error instanceof ApiError && error.status === 401) {
          router.replace(`/entrar?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        setState({ status: 'error', error });
      });
    return () => {
      alive = false;
    };
  }, [n, ...deps]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { state, setState, reload };
}
