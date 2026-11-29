import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EditTour } from '@/features/guide/TourWizard';

export const metadata: Metadata = { title: 'Editar tour' };

async function Editor({ params }: { params: PageProps<'/app/tours/[tourId]'>['params'] }) {
  const { tourId } = await params;
  return <EditTour tourId={tourId} />;
}

export default function Page({ params }: PageProps<'/app/tours/[tourId]'>) {
  return (
    <Suspense>
      <Editor params={params} />
    </Suspense>
  );
}
