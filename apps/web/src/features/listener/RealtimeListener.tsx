'use client';

// Este módulo es el ÚNICO de la zona del oyente que importa @radioguia/realtime-client (y, con él, livekit-client).
// ListenerSession lo carga con import() cuando la página ya está pintada, para que no pese en el JS inicial de
// /l/[code] (plan C §3.1, objetivo < 150 KB).
import type { Lang } from '@radioguia/contracts';
import { type ListenerActions, type ListenerState, useListenerSession } from '@radioguia/realtime-client';
import { useEffect } from 'react';
import { RealtimeRoot } from '@/features/realtime/realtime-root';

export interface ListenerSnapshot {
  state: ListenerState;
  actions: ListenerActions;
}

function Host({
  code,
  initialLang,
  onChange,
}: {
  code: string;
  initialLang: Lang;
  onChange: (s: ListenerSnapshot) => void;
}) {
  const { state, actions } = useListenerSession({ joinCode: code, initialLang });
  useEffect(() => onChange({ state, actions }), [state, actions, onChange]);
  return null;
}

/** Monta el hook del oyente y publica su estado y acciones (no pinta nada). */
export function RealtimeListener(props: { code: string; initialLang: Lang; onChange: (s: ListenerSnapshot) => void }) {
  return (
    <RealtimeRoot area="listener">
      <Host {...props} />
    </RealtimeRoot>
  );
}
