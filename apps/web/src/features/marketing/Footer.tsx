import Link from 'next/link';
import { Logo } from '@/components/brand';

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <Logo className="text-[24px]" />
          <p className="text-small text-text-muted">Hecho en Oviedo.</p>
        </div>
        <nav aria-label="Pie" className="flex flex-wrap gap-x-6 gap-y-2 text-small">
          <Link href="/privacidad" className="-my-3 inline-block py-3 text-text-muted hover:text-text">
            Privacidad
          </Link>
          <Link href="/entrar" className="-my-3 inline-block py-3 text-text-muted hover:text-text">
            Entrar
          </Link>
          <Link href="/registro" className="-my-3 inline-block py-3 text-text-muted hover:text-text">
            Crear cuenta
          </Link>
        </nav>
      </div>
    </footer>
  );
}
