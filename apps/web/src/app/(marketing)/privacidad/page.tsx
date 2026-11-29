import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Footer } from '@/features/marketing/Footer';
import { SiteHeader } from '@/features/marketing/Hero';

export const metadata: Metadata = {
  title: 'Privacidad',
  description: 'Qué datos trata Radioguía, para qué y quién los trata por nosotros.',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-title">{title}</h2>
      <div className="flex flex-col gap-3 text-body text-text-muted [&_strong]:text-text">{children}</div>
    </section>
  );
}

const PROCESSORS = [
  ['LiveKit', 'Transporte del audio en directo entre el guía y los oyentes'],
  ['Soniox', 'Transcripción, traducción y voz sintética (residencia de datos en la UE solicitada)'],
  ['Vercel', 'Alojamiento de la web'],
  ['Neon', 'Base de datos de cuentas de guía, tours y valoraciones'],
  ['Fly.io', 'Servidor que traduce en directo'],
] as const;

/** Texto de privacidad a partir de BRIEFING §11 (RGPD). El contacto lo rellena un humano. */
export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-[var(--reading-max)] flex-col gap-10 px-5 py-14">
        <header className="flex flex-col gap-3">
          <h1 className="font-display text-display-m sm:text-display-l">Privacidad</h1>
          <p className="text-title text-text-muted">
            Lo corto: no grabamos tu voz ni la del guía, y no te pedimos datos para escuchar.
          </p>
        </header>
        <Section title="Si escuchas un tour">
          <p>
            <strong>No grabamos audio, nunca.</strong> La voz del guía se traduce en directo y los subtítulos solo
            existen en memoria mientras dura la visita; al terminar, desaparecen.
          </p>
          <p>
            No te pedimos nombre, email ni teléfono. Tu móvil guarda un identificador aleatorio para reconectarte si se
            corta la red. Si dejas una valoración, no guardamos tu IP ni ningún identificador tuyo con ella. Las IP solo
            se usan en memoria para frenar abusos.
          </p>
        </Section>
        <Section title="La traducción la hace una IA">
          <p>
            La traducción y la voz que oyes se generan automáticamente con inteligencia artificial. Puede equivocarse,
            sobre todo con nombres propios; el guía puede añadir un glosario para evitarlo.
          </p>
        </Section>
        <Section title="Si eres guía">
          <p>
            Guardamos los datos de tu cuenta (nombre visible, email, ciudad y, si los añades, tus enlaces de propina y
            reseña), tus tours y glosarios, y las cifras de cada visita (duración, oyentes, retraso, coste). Base legal:
            el contrato del servicio.
          </p>
          <p>La transcripción de una visita solo se guarda si lo activas en ese tour, y se borra a los 30 días.</p>
        </Section>
        <Section title="Quién trata los datos por nosotros">
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {PROCESSORS.map(([name, what]) => (
              <li key={name} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-6">
                <strong className="w-24 shrink-0">{name}</strong>
                <span>{what}</span>
              </li>
            ))}
          </ul>
          <p>Según su documentación, Soniox no usa el contenido que le enviamos para entrenar sus modelos.</p>
        </Section>
        <Section title="Contacto y derechos">
          <p>
            Puedes pedir acceso, rectificación o borrado de tus datos escribiendo a{' '}
            <strong>[correo de contacto pendiente]</strong>. Responsable: <strong>[razón social pendiente]</strong>.
          </p>
        </Section>
        <p className="text-small text-text-muted">
          <Link href="/" className="underline underline-offset-4">
            Volver al inicio
          </Link>
        </p>
      </main>
      <Footer />
    </>
  );
}
