// Controlador de retraso por idioma (BRIEFING §8.5). Se evalúa al encolar cada segmento.
//
//   retraso previsto = (ahora − srcEndWall) + audio en cola + ttsTtfbEma      (EMA con α = 0,3)
//
//   Nivel  Previsto        Velocidad  Silencios                 Condensación  Modo
//   N0     < 2 000 ms      1,00       normales                  no            normal
//   N1     2 000–3 000     1,10       recorte de bordes > 80 ms no            normal
//   N2     3 000–4 500     1,20       recorte agresivo (40 ms)  ligera        catchup
//   N3     4 500–7 000     1,30       recorte agresivo          ligera        catchup (+ alerta si dura > 3 s)
//   N4     > 7 000         —          —                         —             resincronizar: se vacía la cola, lo
//                                                                             pendiente sale `skipped` y el segmento
//                                                                             actual suena a 1,15
// Histéresis: subir es inmediato; para bajar hay que quedar 500 ms por debajo del umbral inferior del nivel actual
// durante 2 segmentos seguidos. Alerta `lag_high`: algún tiempo en N3 (o N4) durante > 3 s; se apaga al bajar a N1.
import { LAG } from '@radioguia/contracts';

export type LagLevel = 0 | 1 | 2 | 3 | 4;
export type SilenceTrim = 'none' | 'edges' | 'aggressive';

/** Límites inferiores de cada nivel (ms). N1 empieza en 2 000, N4 en LAG.dropAboveMs (7 000). */
export const LEVEL_FLOOR_MS: Record<LagLevel, number> = {
  0: 0,
  1: 2000,
  2: 3000,
  3: LAG.amberMaxMs,
  4: LAG.dropAboveMs,
};
export const LEVEL_SPEED: Record<LagLevel, number> = { 0: 1.0, 1: 1.1, 2: 1.2, 3: 1.3, 4: 1.15 };
export const HYSTERESIS_MS = 500;
export const HYSTERESIS_SEGMENTS = 2;
export const ALERT_AFTER_MS = 3000;
export const TTFB_EMA_ALPHA = 0.3;
/** Silencio máximo que se deja en cada borde del segmento (ms). */
export const TRIM_KEEP_MS: Record<SilenceTrim, number | null> = { none: null, edges: 80, aggressive: 20 };

export interface LagDecision {
  level: LagLevel;
  predictedMs: number;
  speed: number;
  silence: SilenceTrim;
  condense: boolean;
  mode: 'normal' | 'catchup';
  /** N4: vaciar la cola y marcar lo pendiente como `skipped` antes de encolar este segmento. */
  resync: boolean;
}

export interface LagControllerOptions {
  now: () => number;
  /** TTFB inicial antes de medir ninguno (ms). */
  initialTtfbMs?: number;
}

export function levelFor(predictedMs: number): LagLevel {
  if (predictedMs >= LEVEL_FLOOR_MS[4]) return 4;
  if (predictedMs >= LEVEL_FLOOR_MS[3]) return 3;
  if (predictedMs >= LEVEL_FLOOR_MS[2]) return 2;
  if (predictedMs >= LEVEL_FLOOR_MS[1]) return 1;
  return 0;
}

function decisionFor(level: LagLevel, predictedMs: number, resync: boolean): LagDecision {
  return {
    level,
    predictedMs: Math.round(predictedMs),
    speed: LEVEL_SPEED[level],
    silence: level === 0 ? 'none' : level === 1 ? 'edges' : 'aggressive',
    condense: level >= 2,
    mode: level >= 2 ? 'catchup' : 'normal',
    resync,
  };
}

export class LagController {
  private level: LagLevel = 0;
  private belowCount = 0;
  private ttfbEma: number;
  private highSince: number | null = null;
  private alerting = false;
  /** Velocidad del último segmento encolado (para `status.langs[x].speed`). */
  lastSpeed = 1;
  resyncs = 0;

  constructor(private readonly opts: LagControllerOptions) {
    this.ttfbEma = opts.initialTtfbMs ?? 250;
  }

  get currentLevel(): LagLevel {
    return this.level;
  }

  get ttfbEmaMs(): number {
    return this.ttfbEma;
  }

  observeTtfb(ms: number): void {
    this.ttfbEma = TTFB_EMA_ALPHA * ms + (1 - TTFB_EMA_ALPHA) * this.ttfbEma;
  }

  predict(srcEndWallMs: number, queuedMs: number): number {
    return Math.max(0, this.opts.now() - srcEndWallMs) + Math.max(0, queuedMs) + this.ttfbEma;
  }

  /** Decide cómo encolar un segmento cuyo original terminó en `srcEndWallMs`, con `queuedMs` de audio por delante. */
  decide(srcEndWallMs: number, queuedMs: number): LagDecision {
    const predicted = this.predict(srcEndWallMs, queuedMs);
    const target = levelFor(predicted);
    if (target === 4) {
      // Resincronizar: tras vaciar la cola solo queda la espera propia del segmento.
      this.resyncs += 1;
      const after = this.predict(srcEndWallMs, 0);
      this.setLevel(Math.min(3, levelFor(after)) as LagLevel);
      this.belowCount = 0;
      this.lastSpeed = LEVEL_SPEED[4];
      this.updateAlert(4);
      return decisionFor(4, predicted, true);
    }
    if (target > this.level) {
      this.setLevel(target);
      this.belowCount = 0;
    } else if (target < this.level) {
      if (predicted < LEVEL_FLOOR_MS[this.level] - HYSTERESIS_MS) {
        this.belowCount += 1;
        if (this.belowCount >= HYSTERESIS_SEGMENTS) {
          this.setLevel(target);
          this.belowCount = 0;
        }
      } else {
        this.belowCount = 0;
      }
    } else {
      this.belowCount = 0;
    }
    const d = decisionFor(this.level, predicted, false);
    this.lastSpeed = d.speed;
    this.updateAlert(this.level);
    return d;
  }

  /** `lag_high` activo: N3 o más durante > 3 s; se apaga al bajar a N1 o menos. Se evalúa con el reloj actual. */
  alert(): boolean {
    this.updateAlert(this.level);
    return this.alerting;
  }

  private setLevel(l: LagLevel): void {
    this.level = l;
  }

  private updateAlert(level: LagLevel): void {
    const now = this.opts.now();
    if (level >= 3) {
      this.highSince ??= now;
      if (now - this.highSince > ALERT_AFTER_MS) this.alerting = true;
    } else {
      this.highSince = null;
      if (level <= 1) this.alerting = false;
    }
  }
}
