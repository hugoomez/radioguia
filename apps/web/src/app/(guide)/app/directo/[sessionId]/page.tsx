import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LiveConsole } from '@/features/guide/LiveConsole';

export const metadata: Metadata = { title: 'En directo' };

async function Body({ params }: { params: PageProps<'/app/directo/[sessionId]'>['params'] }) {
  const { sessionId } = await params;
  return <LiveConsole sessionId={sessionId} />;
}

export default function Page({ params }: PageProps<'/app/directo/[sessionId]'>) {
  return (
    <Suspense>
      <Body params={params} />
    </Suspense>
  );
}
