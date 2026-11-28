import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/p/[sessionId]'>) {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Proyector" route="/p/[sessionId]" spec="§2.5 y §9.5" params={props.params} />
    </Suspense>
  );
}
