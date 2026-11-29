'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { CathedralMark, Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';

/** Error global: título humano, qué hacer y dos salidas (reintentar o volver al inicio). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.warn('[radioguia] error de pantalla', error.digest ?? error.message);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-5 py-8">
      <Logo className="text-[28px]" />
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <CathedralMark className="h-28 w-auto" />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-display-m">Algo no ha ido bien</h1>
          <p className="text-body text-text-muted">
            Vuelve a intentarlo. Si estabas escuchando un tour, el guía sigue hablando: en unos segundos estarás de
            vuelta.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <Button size="lg" onClick={reset}>
            Reintentar
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/">Ir al inicio</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
