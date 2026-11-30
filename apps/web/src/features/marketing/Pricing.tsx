import { Check } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

/**
 * Planes (BRIEFING §2.2 G3 y §8.9). Guía: 39 €/mes con 5 h de traducción; el precio de Empresa no está en el repo
 * (plan de empresa): "Hablemos" hasta que lo confirme un humano (DECISIONS, C13).
 */
const PLANS = [
  {
    name: 'Gratis',
    price: '0 €',
    per: '',
    note: 'Para probar con tu grupo, sin traducción.',
    features: ['Tu voz en directo en el móvil de cada turista', 'QR y código para entrar'],
    cta: 'Crear cuenta',
    primary: false,
  },
  {
    name: 'Guía',
    price: '39 €',
    per: 'al mes',
    note: 'Para el guía autónomo.',
    features: [
      'Hasta 3 idiomas a la vez',
      '5 horas de traducción al mes',
      'Glosario de nombres propios por tour',
      'Propina y reseña al final',
    ],
    cta: 'Probar con un tour',
    primary: true,
  },
  {
    name: 'Empresa',
    price: 'Hablemos',
    per: '',
    note: 'Para agencias, museos y cruceros.',
    features: ['Hasta 5 idiomas a la vez', 'Varios guías', 'Pantalla para museos y salas'],
    cta: 'Escríbenos',
    primary: false,
  },
] as const;

export function Pricing() {
  return (
    <section id="precios" aria-labelledby="precios-h" className="scroll-mt-20 py-20 sm:py-28">
      <h2 id="precios-h" className="font-display text-display-m sm:text-display-l">
        Precios
      </h2>
      <p className="mt-4 max-w-[56ch] text-body text-text-muted">
        La traducción se paga por idioma y por minuto hablado, no por oyente: da igual que te escuchen diez o sesenta
        personas.
      </p>
      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <li
            key={p.name}
            className={`raised flex flex-col gap-6 rounded-lg border p-6 ${p.primary ? 'border-2 border-text bg-surface' : 'border-line'}`}
          >
            <div className="flex flex-col gap-1">
              <h3 className="text-title">{p.name}</h3>
              <p className="text-small text-text-muted">{p.note}</p>
            </div>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-display-m">{p.price}</span>
              {p.per ? <span className="text-small text-text-muted">{p.per}</span> : null}
            </p>
            <ul className="flex flex-col gap-2 text-body">
              {p.features.map((f) => (
                <li key={f} className="flex gap-3">
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-stone" />
                  {f}
                </li>
              ))}
            </ul>
            <Button asChild variant={p.primary ? 'default' : 'outline'} className="mt-auto">
              <Link href="/registro">{p.cta}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
