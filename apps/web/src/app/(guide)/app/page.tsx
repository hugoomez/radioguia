import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page() {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Panel del guía" route="/app" spec="§2.2 G2" />
    </Suspense>
  );
}
