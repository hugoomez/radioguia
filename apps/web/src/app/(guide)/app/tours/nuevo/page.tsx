import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page() {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Nuevo tour" route="/app/tours/nuevo" spec="§2.2 G3" />
    </Suspense>
  );
}
