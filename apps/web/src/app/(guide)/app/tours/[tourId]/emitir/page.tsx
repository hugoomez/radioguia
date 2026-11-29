import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Preflight } from '@/features/guide/Preflight';

export const metadata: Metadata = { title: 'Preparar emisión' };

async function Body({ params }: { params: PageProps<'/app/tours/[tourId]/emitir'>['params'] }) {
  const { tourId } = await params;
  return <Preflight tourId={tourId} />;
}

export default function Page({ params }: PageProps<'/app/tours/[tourId]/emitir'>) {
  return (
    <Suspense>
      <Body params={params} />
    </Suspense>
  );
}
