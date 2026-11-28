import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page() {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Crear cuenta" route="/registro" spec="§2.2 G1" />
    </Suspense>
  );
}
