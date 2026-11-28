import { Suspense } from 'react';
import { ListenerDebug } from '@/components/dev/realtime-debug';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';
import { RealtimeRoot } from '@/features/realtime/realtime-root';

export default function Page(props: PageProps<'/l/[code]'>) {
  return (
    <Suspense>
      <RealtimeRoot>
        <ScreenPlaceholder screen="Entrada del oyente" route="/l/[code]" spec="§2.3 T1" params={props.params}>
          <ListenerDebug params={props.params} />
        </ScreenPlaceholder>
      </RealtimeRoot>
    </Suspense>
  );
}
