'use client';

import type { ProjectorState } from '@radioguia/realtime-client';
import { formatLag } from '@/components/brand';

/**
 * Tecla D: estado técnico en mono, esquina superior izquierda. Es el único sitio donde el proyector explica un
 * error o una reconexión (al jurado nunca se le enseña una pantalla de error).
 */
export function DebugOverlay({ state }: { state: ProjectorState }) {
  const s = state.session;
  const rows: [string, string][] = [
    ['proyector', state.status],
    ['worker', s?.state ?? '—'],
    ['alerta', s?.alert ?? '—'],
    [
      'guía',
      s
        ? `${s.guide.connected ? 'conectado' : 'sin conexión'} · mic ${s.guide.micPublished ? 'sí' : 'no'} · ${s.guide.speaking ? 'hablando' : 'callado'}`
        : '—',
    ],
    ['oyentes', String(state.listenersTotal)],
    ['transcurrido', s ? `${s.elapsedSec} s (habla ${s.speakingSec} s)` : '—'],
    ['coste', s ? `${s.costUsd.toFixed(4)} USD` : '—'],
    ['marcas', s ? String(s.flagsTotal) : '—'],
    ['error', state.error ? `${state.error.code}: ${state.error.message}` : '—'],
  ];
  return (
    <aside
      aria-label="Depuración"
      className="fixed top-4 left-4 z-50 max-w-[720px] rounded-md border border-line bg-bg/95 p-5 font-mono text-[15px] leading-6 text-text tabular shadow-card"
    >
      <table>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="pr-6 text-left font-normal text-text-muted">
                {k}
              </th>
              <td className={k === 'error' && state.error ? 'text-bad' : undefined}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="mt-3 w-full border-t border-line pt-2">
        <thead>
          <tr className="text-text-muted">
            {['idioma', 'modo', 'oyentes', 'retraso', 'p95', 'cola', 'vel.'].map((h) => (
              <th key={h} className="pt-2 pr-5 text-left font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {state.lanes.map((l) => (
            <tr key={l.lang}>
              <td className="pr-5">{l.lang}</td>
              <td className="pr-5">{l.status?.mode ?? (l.lang === 'es' ? 'original' : '—')}</td>
              <td className="pr-5">{l.listeners}</td>
              <td className="pr-5">{formatLag(l.status?.lagMs)}</td>
              <td className="pr-5">{formatLag(l.status?.lagP95Ms)}</td>
              <td className="pr-5">{l.status ? `${l.status.queueMs} ms` : '—'}</td>
              <td>{l.status ? l.status.speed.toFixed(2) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-text-muted">RTT y reintentos de reconexión: no los expone ProjectorState (api.ts).</p>
    </aside>
  );
}
