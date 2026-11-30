import Link from 'next/link';
import { CathedralMark, Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';

/** 404 global: humano y con salida (al inicio o a escribir el código de un tour). */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-5 py-8">
      <Link href="/" aria-label="Radioguía, inicio" className="inline-flex min-h-11 items-center">
        <Logo className="text-[28px]" />
      </Link>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <CathedralMark className="h-28 w-auto" />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-display-m">Esta página no existe</h1>
          <p className="text-body text-text-muted">Si buscabas un tour, escribe el código que te ha dado tu guía.</p>
          {/* El turista que llega aquí puede no leer español: la misma frase en inglés, separada y marcada. */}
          <p lang="en" className="text-small text-text-muted italic">
            Looking for a tour? Enter the code your guide gave you.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <Button asChild size="lg">
            <Link href="/l/codigo">Escribir el código del tour</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/">Ir al inicio</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
