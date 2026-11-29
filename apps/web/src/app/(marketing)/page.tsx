import type { Metadata } from 'next';
import { Footer } from '@/features/marketing/Footer';
import { Hero, SiteHeader } from '@/features/marketing/Hero';
import { HowItWorks } from '@/features/marketing/HowItWorks';
import { Pricing } from '@/features/marketing/Pricing';

export const metadata: Metadata = {
  title: { absolute: 'Radioguía · Un guía, todos los idiomas, cero aparatos' },
  description:
    'Traducción simultánea por IA para visitas guiadas: hablas en español y cada turista te oye en su idioma, en su móvil.',
};

export default function Landing() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-5">
        <Hero />
        <HowItWorks />
        <Pricing />
      </main>
      <Footer />
    </>
  );
}
