import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/app/tours/[tourId]'>) {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Editar tour" route="/app/tours/[tourId]" spec="§2.2 G3" params={props.params} />
    </Suspense>
  );
}
