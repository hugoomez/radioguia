import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProjectorRoot } from '@/features/projector/ProjectorRoot';

export const metadata: Metadata = { title: 'Proyector', robots: { index: false } };

// El panel se monta en el cliente (lee ?k=); el segmento no se prerenderiza entero (DECISIONS, C04/C07).
export const instant = false;

async function Projector({ params }: { params: PageProps<'/p/[sessionId]'>['params'] }) {
  const { sessionId } = await params;
  return <ProjectorRoot sessionId={sessionId} />;
}

export default function ProjectorPage({ params }: PageProps<'/p/[sessionId]'>) {
  return (
    <Suspense>
      <Projector params={params} />

      <RealtimeRoot area="projector">
        <ScreenPlaceholder screen="Proyector" route="/p/[sessionId]" spec="§2.5 y §9.5" params={props.params}>
          <ProjectorDebug params={props.params} />
        </ScreenPlaceholder>
      </RealtimeRoot>
    </Suspense>
  );
}
