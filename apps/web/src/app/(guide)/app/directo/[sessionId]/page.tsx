import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/app/directo/[sessionId]'>) {
  return (
    <Suspense>
      <ScreenPlaceholder
        screen="Consola en directo"
        route="/app/directo/[sessionId]"
        spec="§2.2 G5"
        params={props.params}
      />
    </Suspense>
  );
}
