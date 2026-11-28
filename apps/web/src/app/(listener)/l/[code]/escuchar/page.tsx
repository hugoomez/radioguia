import { Suspense } from 'react';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';

export default function Page(props: PageProps<'/l/[code]/escuchar'>) {
  return (
    <Suspense>
      <ScreenPlaceholder
        screen="Reproductor del oyente"
        route="/l/[code]/escuchar"
        spec="§2.3 T2"
        params={props.params}
      />
    </Suspense>
  );
}
