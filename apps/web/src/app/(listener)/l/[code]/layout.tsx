import { Suspense } from 'react';
import { JoinFallback } from '@/features/listener/JoinScreen';
import { ListenerSession } from '@/features/listener/ListenerSession';

/**
 * La sesión del oyente vive en el layout: la comparten la entrada y el reproductor, así que el audio y los
 * subtítulos siguen al pasar de una a otra. El tiempo real se carga aparte (ListenerSession → RealtimeListener).
 */
async function Root({ params, children }: { params: LayoutProps<'/l/[code]'>['params']; children: React.ReactNode }) {
  const { code } = await params;
  return (
    <ListenerSession code={decodeURIComponent(code).trim().toUpperCase()} fallback={<JoinFallback />}>
      {children}
    </ListenerSession>
  );
}

export default function ListenerLayout({ params, children }: LayoutProps<'/l/[code]'>) {
  return (
    <Suspense fallback={<JoinFallback />}>
      <Root params={params}>{children}</Root>
    </Suspense>
  );
}
