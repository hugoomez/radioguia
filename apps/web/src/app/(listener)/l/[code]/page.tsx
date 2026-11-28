import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/l/[code]'>) {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Entrada del oyente" route="/l/[code]" spec="§2.3 T1" params={props.params} />
    </Suspense>
  );
}
