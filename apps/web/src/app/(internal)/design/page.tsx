import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { DesignBench } from '@/components/dev/design-bench';

export const metadata: Metadata = { title: 'Sistema de diseño', robots: { index: false } };

/** /design: banco visual. Visible en desarrollo, o en producción con ?k=DESIGN_KEY. */
async function Gate({ searchParams }: { searchParams: PageProps<'/design'>['searchParams'] }) {
  const { k } = await searchParams;
  const key = process.env.DESIGN_KEY;
  if (process.env.NODE_ENV === 'production' && !(key && k === key)) notFound();
  return <DesignBench />;
}

export default function DesignPage(props: PageProps<'/design'>) {
  return (
    <Suspense>
      <Gate searchParams={props.searchParams} />
    </Suspense>
  );
}
