'use client';

import type { Me } from '@radioguia/contracts';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { getApiClient } from '@/lib/api-client';
import { G } from './copy';

/** Carcasa de las pantallas del guía: barra superior (logo, guía, salir) y contenido a 960 px como máximo. */
export function GuideShell({ me, children, wide }: { me?: Me | null; children: ReactNode; wide?: boolean }) {
  const router = useRouter();
  const signOut = async () => {
    await getApiClient()
      .signOut()
      .catch(() => {});
    router.push('/entrar');
  };
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line">
        <div
          className={`mx-auto flex h-16 items-center justify-between gap-4 px-5 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}
        >
          <Link href="/app" aria-label="Radioguía: tus tours" className="-my-1 inline-flex min-h-11 items-center">
            <Logo className="text-[26px]" />
          </Link>
          {me ? (
            <div className="flex items-center gap-2">
              <span className="hidden text-small text-text-muted sm:inline">
                {me.displayName} · {me.city}
              </span>
              <Button variant="ghost" size="icon" aria-label={G.signOut} onClick={signOut}>
                <LogOut />
              </Button>
            </div>
          ) : null}
        </div>
      </header>
      <div className={`mx-auto px-5 py-8 sm:py-12 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</div>
    </div>
  );
}
