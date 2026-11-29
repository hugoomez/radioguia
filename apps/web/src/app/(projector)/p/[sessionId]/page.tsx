import { Suspense } from 'react';
import { ProjectorDebug } from '@/components/dev/realtime-debug';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';
import { RealtimeRoot } from '@/features/realtime/realtime-root';

export default function Page(props: PageProps<'/p/[sessionId]'>) {
  return (
    <Suspense>
      <RealtimeRoot area="projector">
        <ScreenPlaceholder screen="Proyector" route="/p/[sessionId]" spec="§2.5 y §9.5" params={props.params}>
          <ProjectorDebug params={props.params} />
        </ScreenPlaceholder>
      </RealtimeRoot>
    </Suspense>
  );
}
