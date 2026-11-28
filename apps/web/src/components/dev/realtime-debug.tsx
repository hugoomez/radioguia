'use client';

import type { Lang } from '@radioguia/contracts';
import { useGuideBroadcast, useListenerSession, useProjectorFeed } from '@radioguia/realtime-client';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, use } from 'react';
import { Button } from '@/components/ui/button';

type Params = Promise<Record<string, string | string[] | undefined>>;
const str = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''));

function StatePre({ state }: { state: unknown }) {
  return (
    <pre data-testid="hook-state" className="max-h-[60vh] overflow-auto rounded-md bg-surface p-4 font-mono text-small">
      {JSON.stringify(state, null, 2)}
    </pre>
  );
}

function Caption({ text, testId }: { text: string | undefined; testId: string }) {
  return (
    <p data-testid={testId} className="min-h-12 text-caption-mobile">
      {text ?? '—'}
    </p>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export function ListenerDebug({ params }: { params: Params }) {
  const code = str(use(params).code);
  const lang = useSearchParams().get('lang') as Lang | null;
  const { state, actions } = useListenerSession({ joinCode: code, ...(lang && { initialLang: lang }) });
  return (
    <>
      <p className="font-mono text-small">
        estado: <strong data-testid="listener-status">{state.status}</strong> · idioma: {state.lang}
      </p>
      <Caption testId="current-caption" text={state.current?.text} />
      <Row>
        <Button onClick={() => void actions.start()}>Empezar a escuchar</Button>
        {(['en', 'fr', 'de', 'es'] as const).map((l) => (
          <Button key={l} variant="outline" onClick={() => void actions.setLang(l)}>
            {l}
          </Button>
        ))}
      </Row>
      <StatePre state={state} />
    </>
  );
}

export function GuideDebug({ params }: { params: Params }) {
  const sessionId = str(use(params).sessionId);
  const { state, actions } = useGuideBroadcast({ sessionId });
  return (
    <>
      <p className="font-mono text-small">
        estado: <strong data-testid="guide-status">{state.status}</strong> · micro {Math.round(state.micLevel * 100)} %
        · {state.elapsedSec} s
      </p>
      <Caption testId="source-caption" text={state.sourceCaption?.text} />
      <Row>
        <Button onClick={() => void actions.runPreflight()}>Comprobación previa</Button>
        <Button onClick={() => void actions.goLive()}>Empezar a emitir</Button>
        <Button variant="outline" onClick={() => actions.setMuted(!state.micMuted)}>
          {state.micMuted ? 'Activar micro' : 'Silenciar'}
        </Button>
        <Button variant="outline" onClick={() => (state.status === 'paused' ? actions.resume() : actions.pause())}>
          {state.status === 'paused' ? 'Reanudar' : 'Pausar'}
        </Button>
        <Button variant="destructive" onClick={() => void actions.end()}>
          Terminar tour
        </Button>
      </Row>
      <StatePre state={state} />
    </>
  );
}

export function ProjectorDebug({ params }: { params: Params }) {
  const sessionId = str(use(params).sessionId);
  const projectorKey = useSearchParams().get('k') ?? '';
  const { state, actions } = useProjectorFeed({ sessionId, projectorKey });
  return (
    <>
      <p className="font-mono text-small">
        estado: <strong data-testid="projector-status">{state.status}</strong> · {state.listenersTotal} oyentes
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {state.lanes.map((lane) => (
          <div key={lane.lang} data-testid={`lane-${lane.lang}`} className="rounded-md border border-line p-3">
            <p className="font-mono text-small text-text-muted">
              {lane.lang} · {lane.listeners} ·{' '}
              {lane.status ? `${(lane.status.lagMs / 1000).toFixed(1)} s` : 'voz original'}
            </p>
            <p>{lane.current?.text ?? '—'}</p>
          </div>
        ))}
      </div>
      <Row>
        <Button variant="outline" onClick={actions.showSummary}>
          Resumen
        </Button>
        <Button variant="outline" onClick={actions.startReplay}>
          Replay
        </Button>
        <Button variant="outline" onClick={actions.stopReplay}>
          Parar replay
        </Button>
      </Row>
      <StatePre state={state} />
    </>
  );
}
