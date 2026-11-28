import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/app/sesiones/[sessionId]'>) {
  return (
    <Suspense>
      <ScreenPlaceholder
        screen="Resumen de la sesión"
        route="/app/sesiones/[sessionId]"
        spec="§2.2 G6"
        params={props.params}
      />
    </Suspense>
  );
}
