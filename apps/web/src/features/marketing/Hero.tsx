import Link from 'next/link';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { PhoneMock } from './PhoneMock';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/90 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Radioguía, inicio" className="inline-flex min-h-11 items-center">
          <Logo animated className="text-[28px]" />
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-1 sm:gap-4">
          <a
            href="#como-funciona"
            className="hidden h-12 items-center px-2 text-body text-text-muted hover:text-text sm:inline-flex"
          >
            Cómo funciona
          </a>
          <a
            href="#precios"
            className="hidden h-12 items-center px-2 text-body text-text-muted hover:text-text sm:inline-flex"
          >
            Precios
          </a>
          <Link href="/entrar" className="inline-flex h-12 items-center px-2 text-body text-text hover:underline">
            Entrar
          </Link>
        </nav>
      </div>
    </header>
  );
}

/**
 * Hero: la promesa en Instrument Serif, una frase que la explica y las dos acciones; a la derecha el reproductor
 * del turista con la misma frase del guía pasando por cuatro idiomas.
 */
export function Hero() {
  return (
    <section className="grid items-center gap-14 pt-12 pb-20 sm:pt-20 lg:grid-cols-[minmax(0,1.15fr)_auto] lg:gap-20 lg:pb-28">
      <div className="flex flex-col gap-8">
        <h1 className="font-display text-[56px] leading-[1.02] text-balance sm:text-display-xl">
          Un guía, todos los idiomas, cero aparatos.
        </h1>
        <p className="max-w-[46ch] text-title text-text-muted">
          Hablas en español. Cada turista te oye en su idioma, en su propio móvil y con sus auriculares, sin instalar
          nada. La traducción la hace la IA, por céntimos por visita.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/registro">Probar con un tour</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href="#como-funciona">Ver cómo funciona</a>
          </Button>
        </div>
        <p className="text-small text-text-muted">Español → English, Français, Deutsch, Italiano, Português.</p>
      </div>
      <PhoneMock />
    </section>
  );
}
