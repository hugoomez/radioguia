import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/app/tours/[tourId]/emitir'>) {
  return (
    <Suspense>
      <ScreenPlaceholder
        screen="Preparar emisión"
        route="/app/tours/[tourId]/emitir"
        spec="§2.2 G4"
        params={props.params}
      />
    </Suspense>
  );
}
