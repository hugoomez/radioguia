import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page() {
  return (
    <Suspense>
      <ScreenPlaceholder screen="Landing" route="/" spec="§9.5" />
    </Suspense>
  );
}
