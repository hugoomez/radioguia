'use client';

import { useSearchParams } from 'next/navigation';
import { type ReactNode, use } from 'react';

interface ScreenPlaceholderProps {
  /** Nombre de la pantalla, en español. */
  screen: string;
  /** Ruta tal como aparece en el briefing (§2). */
  route: string;
  /** Sección del briefing que la describe. */
  spec: string;
  params?: Promise<Record<string, string | string[] | undefined>>;
  children?: ReactNode;
}

/**
 * Marcador provisional de la fase común: nombre de la pantalla, parámetros y el estado del hook
 * correspondiente en un <pre> (para comprobar que los mocks funcionan). El Agente C lo sustituye.
 */
export function ScreenPlaceholder({ screen, route, spec, params, children }: ScreenPlaceholderProps) {
  const resolved = params ? use(params) : {};
  const search = Object.fromEntries(useSearchParams().entries());
  return (
    <main className="mx-auto flex min-h-dvh max-w-[var(--reading-max)] flex-col gap-4 px-5 py-10">
      <p className="font-mono text-small text-text-muted">{route}</p>
      <h1 className="font-display text-display-m text-text">{screen}</h1>
      <p className="text-small text-text-muted">
        Pantalla provisional de la fase común · diseño en {spec} del briefing.
      </p>
      <pre data-testid="placeholder-params" className="overflow-auto rounded-md bg-surface p-4 font-mono text-small">
        {JSON.stringify({ params: resolved, search }, null, 2)}
      </pre>
      {children}
    </main>
  );
}
