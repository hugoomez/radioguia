import { Suspense } from 'react';
import { JoinFallback } from '@/features/listener/JoinScreen';
import { ListenerSession } from '@/features/listener/ListenerSession';
import { RealtimeRoot } from '@/features/realtime/realtime-root';

/**
 * La sesión del oyente vive en el layout: la comparten la entrada y el reproductor, así que el audio y los
 * subtítulos siguen al pasar de una a otra.
 */
async function Root({ params, children }: { params: LayoutProps<'/l/[code]'>['params']; children: React.ReactNode }) {
  const { code } = await params;
  return (
    <RealtimeRoot>
      <ListenerSession code={decodeURIComponent(code).trim().toUpperCase()} fallback={<JoinFallback />}>
        {children}
      </ListenerSession>
    </RealtimeRoot>
  );
}

export default function ListenerLayout({ params, children }: LayoutProps<'/l/[code]'>) {
  return (
    <Suspense fallback={<JoinFallback />}>
      <Root params={params}>{children}</Root>
    </Suspense>
  );
}
