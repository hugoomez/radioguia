'use client';

import type { SessionSummary as Summary, TargetLang } from '@radioguia/contracts';
import { ArrowLeft, Star } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { endonym, formatCents, formatElapsed, formatLag, langColor, StatusBanner } from '@/components/brand';
import { summaryCard } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isMockApi } from '@/lib/api-client';
import { G } from './copy';
import { GuideShell } from './GuideShell';
import { LagChart, type LagSeries, seriesFromTimeline } from './LagChart';
import { useApi } from './useGuideData';

function Stat({ i, label, value, sub }: { i: number; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={summaryCard(i)}
      className="raised flex flex-col gap-2 rounded-lg bg-surface p-5"
    >
      <dt className="text-small text-text-muted">{label}</dt>
      <dd className="font-mono text-[clamp(28px,3vw,40px)] leading-none whitespace-nowrap tabular">{value}</dd>
      {sub ? <dd className="text-small text-text-muted">{sub}</dd> : null}
    </motion.div>
  );
}

/** Valoraciones: media con estrellas y los comentarios, cada uno con su idioma. */
export function FeedbackList({ feedback }: { feedback: Summary['feedback'] }) {
  if (!feedback.count) return <p className="text-body text-text-muted">Aún no hay valoraciones de esta visita.</p>;
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-3">
        <span className="font-mono text-[40px] leading-none tabular">
          {feedback.avg?.toLocaleString('es-ES', { maximumFractionDigits: 1 })}
        </span>
        <span className="flex" role="img" aria-label={`${feedback.avg} de 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              aria-hidden
              className="size-5"
              style={{
                color: 'var(--stone)',
                fill: n <= Math.round(feedback.avg ?? 0) ? 'var(--stone)' : 'transparent',
              }}
            />
          ))}
        </span>
        <span className="text-small text-text-muted">
          {feedback.count} {feedback.count === 1 ? 'valoración' : 'valoraciones'}
        </span>
      </p>
      <ul className="flex flex-col gap-3">
        {feedback.comments.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: comentarios sin id
          <li key={i} className="flex flex-col gap-1 border-l-2 pl-4" style={{ borderColor: langColor(c.lang) }}>
            <p lang={c.lang} className="text-body">
              «{c.comment}»
            </p>
            <p className="text-small text-text-muted">
              {endonym(c.lang)} · {c.rating}/5
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Resumen de la sesión (/app/sesiones/[id], BRIEFING §2.2 G6): cifras grandes, retraso por idioma (tabla y, si
 * hay datos en el tiempo, gráfico SVG propio), valoraciones y vuelta al panel.
 */
export function SessionSummary({ sessionId }: { sessionId: string }) {
  const { state, reload } = useApi(
    async (api) => {
      const [me, summary] = await Promise.all([api.me(), api.sessionSummary(sessionId)]);
      return { me, summary };
    },
    [sessionId],
  );
  // La serie en el tiempo aún no la da la API (A: api.metrics); en modo simulado sale de la línea de tiempo.
  const [series, setSeries] = useState<LagSeries | null>(null);
  useEffect(() => {
    if (!isMockApi()) return;
    void import('@radioguia/realtime-client/demo-timeline').then((m) => setSeries(seriesFromTimeline(m.DEMO_TIMELINE)));
  }, []);

  const me = state.status === 'ok' ? state.data.me : null;
  return (
    <GuideShell me={me}>
      {state.status === 'loading' ? (
        <div aria-hidden className="flex flex-col gap-6">
          <Skeleton className="h-12 w-2/3" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-56" />
        </div>
      ) : state.status === 'error' ? (
        <StatusBanner
          tone="error"
          title="No hemos podido cargar el resumen."
          action={
            <Button variant="outline" size="sm" onClick={reload}>
              {G.retry}
            </Button>
          }
        />
      ) : (
        <SummaryBody summary={state.data.summary} series={series} />
      )}
    </GuideShell>
  );
}

function SummaryBody({ summary: s, series }: { summary: Summary; series: LagSeries | null }) {
  const langs = Object.entries(s.langs) as [TargetLang, NonNullable<Summary['langs'][TargetLang]>][];
  const peak = langs.reduce((n, [, l]) => n + l.listenersPeak, 0) + s.sourceListenersPeak;
  const flags = langs.reduce((n, [, l]) => n + l.flags, 0);
  return (
    <div className="flex flex-col gap-10" data-testid="session-summary">
      <div className="flex flex-col gap-1">
        <p className="text-small text-text-muted">Visita terminada</p>
        <h1 className="font-display text-display-m text-balance">{s.tourTitle}</h1>
      </div>
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat
          i={0}
          label="Duración"
          value={formatElapsed(s.durationSec)}
          sub={`${Math.round(s.speakingSec / 60)} min hablados`}
        />
        <Stat i={1} label="Oyentes (máximo)" value={peak} sub={`${langs.length} idiomas + español`} />
        <Stat i={2} label="Coste de IA" value={`≈ ${formatCents(s.costUsd)}`} sub="traducción y voz" />
        <Stat i={3} label="Frases no entendidas" value={flags} />
      </dl>

      <section className="flex flex-col gap-4">
        <h2 className="text-title">Retraso por idioma</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left">
            <thead className="text-small text-text-muted">
              <tr className="border-b border-line">
                <th className="py-2 font-normal">Idioma</th>
                <th className="py-2 text-right font-normal">Oyentes</th>
                <th className="py-2 text-right font-normal">p50</th>
                <th className="py-2 text-right font-normal">p95</th>
                <th className="py-2 text-right font-normal">Marcadas</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular">
              <tr className="border-b border-line">
                <td className="py-3 font-sans">
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: langColor('es') }} />
                    Español <span className="text-small text-text-muted">voz original</span>
                  </span>
                </td>
                <td className="py-3 text-right">{s.sourceListenersPeak}</td>
                <td className="py-3 text-right text-text-muted">—</td>
                <td className="py-3 text-right text-text-muted">—</td>
                <td className="py-3 text-right text-text-muted">—</td>
              </tr>
              {langs.map(([l, v]) => (
                <tr key={l} className="border-b border-line">
                  <td className="py-3 font-sans">
                    <span className="inline-flex items-center gap-2" lang={l}>
                      <span aria-hidden className="size-2.5 rounded-full" style={{ background: langColor(l) }} />
                      {endonym(l)}
                    </span>
                  </td>
                  <td className="py-3 text-right">{v.listenersPeak}</td>
                  <td className="py-3 text-right">{formatLag(v.lagP50Ms)}</td>
                  <td className="py-3 text-right">{formatLag(v.lagP95Ms)}</td>
                  <td className="py-3 text-right">{v.flags}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {series ? <LagChart series={series} /> : null}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-title">Valoraciones</h2>
        <FeedbackList feedback={s.feedback} />
      </section>

      <div className="border-t border-line pt-6">
        <Button asChild size="lg">
          <Link href="/app">
            <ArrowLeft /> {G.backToDashboard}
          </Link>
        </Button>
      </div>
    </div>
  );
}
