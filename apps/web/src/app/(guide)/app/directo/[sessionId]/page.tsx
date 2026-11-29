import { Suspense } from 'react';
import { GuideDebug } from '@/components/dev/realtime-debug';
import { ScreenPlaceholder } from '@/components/dev/screen-placeholder';
import { RealtimeRoot } from '@/features/realtime/realtime-root';

export default function Page(props: PageProps<'/app/directo/[sessionId]'>) {
  return (
    <Suspense>
      <RealtimeRoot area="guide">
        <ScreenPlaceholder
          screen="Consola en directo"
          route="/app/directo/[sessionId]"
          spec="§2.2 G5"
          params={props.params}
        >
          <GuideDebug params={props.params} />
        </ScreenPlaceholder>
      </RealtimeRoot>
    </Suspense>
  );
}
