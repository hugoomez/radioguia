// Coste de IA de una sesión en el worker (plan B §B09; BRIEFING §8.9). Envuelve `CostMeter` de packages/pipeline y
// mantiene `rg_cost_usd_total{component}` (stt, tts, prewarm) como contador: en cada `sync()` suma lo nuevo.
// `status.costUsd` = solo directo; `WorkerSummary.costUsd` = directo + precalentado (lo que se gasta de verdad).
import { CostMeter, type CostSnapshot, type TtsBilling } from '@radioguia/pipeline';
import type { Metrics } from '../metrics/registry';

export class SessionCost {
  readonly meter: CostMeter;
  private readonly reported = { stt: 0, tts: 0, prewarm: 0 };
  private sessionLive = false;
  private micLive = false;

  constructor(
    private readonly metrics: Metrics,
    opts: { now: () => number; ttsProvider: string },
  ) {
    const provider: TtsBilling =
      opts.ttsProvider === 'cartesia' ? 'cartesia' : opts.ttsProvider === 'mock' ? 'mock' : 'soniox';
    this.meter = new CostMeter({ now: opts.now, ttsProvider: provider });
  }

  /** El contador del proyector empieza cuando la sesión está `live` Y el micro del guía está publicado. */
  setSessionLive(live: boolean): void {
    this.sessionLive = live;
    this.maybeStart();
  }

  setMicLive(live: boolean): void {
    this.micLive = live;
    this.maybeStart();
  }

  private maybeStart(): void {
    if (this.sessionLive && this.micLive) this.meter.startLive();
  }

  /** Actualiza las métricas de Prometheus con lo acumulado desde la última vez y devuelve el estado. */
  sync(): CostSnapshot {
    const s = this.meter.snapshot();
    const now = { stt: s.live.sttUsd, tts: s.live.ttsUsd, prewarm: s.prewarm.totalUsd };
    for (const component of ['stt', 'tts', 'prewarm'] as const) {
      const delta = now[component] - this.reported[component];
      if (delta > 0) {
        this.metrics.costUsdTotal.inc({ component }, delta);
        this.reported[component] = now[component];
      }
    }
    return s;
  }
}
