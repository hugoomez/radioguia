'use client';

import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand';
import { RealtimeRoot } from '@/features/realtime/realtime-root';
import { ProjectorShell } from './ProjectorShell';

/** Lee la clave del proyector (?k=) en el cliente y monta el panel. Mientras, solo el logo sobre el fondo. */
export function ProjectorRoot({ sessionId }: { sessionId: string }) {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => setKey(new URLSearchParams(window.location.search).get('k') ?? ''), []);
  if (key === null)
    return (
      <main className="flex h-dvh items-center justify-center bg-bg">
        <Logo className="text-[48px]" />
      </main>
    );
  return (
    <RealtimeRoot area="projector">
      <ProjectorShell sessionId={sessionId} projectorKey={key} />
    </RealtimeRoot>
  );
}
