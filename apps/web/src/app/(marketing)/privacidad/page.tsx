import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page() {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Privacidad" route="/privacidad" spec="§11" />
    </Suspense>
  );
}
