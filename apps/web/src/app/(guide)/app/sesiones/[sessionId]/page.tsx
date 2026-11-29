import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SessionSummary } from '@/features/guide/SessionSummary';

export const metadata: Metadata = { title: 'Resumen de la visita' };

async function Body({ params }: { params: PageProps<'/app/sesiones/[sessionId]'>['params'] }) {
  const { sessionId } = await params;
  return <SessionSummary sessionId={sessionId} />;
}

export default function Page({ params }: PageProps<'/app/sesiones/[sessionId]'>) {
  return (
    <Suspense>
      <Body params={params} />
    </Suspense>
  );
}
