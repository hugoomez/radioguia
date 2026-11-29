// Métricas Prometheus del worker (BRIEFING §8.8). Un registro por instancia (los tests crean varias).
import { Counter, collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';

export const LAG_BUCKETS_MS = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7000, 10_000];
const TTFB_BUCKETS_MS = [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000];
const STT_BUCKETS_MS = [100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000];

export function createMetrics(opts: { defaultMetrics?: boolean } = {}) {
  const registry = new Registry();
  if (opts.defaultMetrics) collectDefaultMetrics({ register: registry, prefix: 'rg_process_' });
  const registers = [registry];

  const metrics = {
    registry,
    lagMs: new Histogram({
      name: 'rg_lag_ms',
      help: 'Retraso de extremo a extremo de cada segmento reproducido (ms)',
      labelNames: ['lang'] as const,
      buckets: LAG_BUCKETS_MS,
      registers,
    }),
    queueMs: new Gauge({
      name: 'rg_queue_ms',
      help: 'Audio traducido pendiente de sonar (ms)',
      labelNames: ['lang'] as const,
      registers,
    }),
    ttsTtfbMs: new Histogram({
      name: 'rg_tts_ttfb_ms',
      help: 'Tiempo hasta el primer byte de audio del TTS (ms)',
      labelNames: ['lang', 'provider'] as const,
      buckets: TTFB_BUCKETS_MS,
      registers,
    }),
    sttTokenLatencyMs: new Histogram({
      name: 'rg_stt_token_latency_ms',
      help: 'Desde end_ms del token original hasta su recepción (ms)',
      labelNames: ['stream'] as const,
      buckets: STT_BUCKETS_MS,
      registers,
    }),
    segmentsTotal: new Counter({
      name: 'rg_segments_total',
      help: 'Segmentos emitidos',
      labelNames: ['lang', 'flush_reason'] as const,
      registers,
    }),
    segmentsSkippedTotal: new Counter({
      name: 'rg_segments_skipped_total',
      help: 'Segmentos sin voz (descartados por el control de retraso)',
      labelNames: ['lang', 'flush_reason'] as const,
      registers,
    }),
    speed: new Gauge({
      name: 'rg_speed',
      help: 'Velocidad actual del TTS',
      labelNames: ['lang'] as const,
      registers,
    }),
    listeners: new Gauge({
      name: 'rg_listeners',
      help: 'Oyentes conectados por idioma',
      labelNames: ['lang'] as const,
      registers,
    }),
    engineErrorsTotal: new Counter({
      name: 'rg_engine_errors_total',
      help: 'Errores de los motores de IA',
      labelNames: ['engine', 'code'] as const,
      registers,
    }),
    costUsdTotal: new Counter({
      name: 'rg_cost_usd_total',
      help: 'Coste de IA acumulado (USD)',
      labelNames: ['component'] as const,
      registers,
    }),
    condenseSavedCharsTotal: new Counter({
      name: 'rg_condense_saved_chars_total',
      help: 'Caracteres ahorrados por la condensación ligera (N2/N3)',
      labelNames: ['lang'] as const,
      registers,
    }),
    lagLevel: new Gauge({
      name: 'rg_lag_level',
      help: 'Nivel del controlador de retraso (0–4, BRIEFING §8.5)',
      labelNames: ['lang'] as const,
      registers,
    }),
    sessions: new Gauge({
      name: 'rg_sessions',
      help: 'Sesiones por estado',
      labelNames: ['state'] as const,
      registers,
    }),
  };
  return metrics;
}

export type Metrics = ReturnType<typeof createMetrics>;
