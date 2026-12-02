// Supervisor de un flujo lógico de STT (`es` o un destino), BRIEFING §8.7 (plan B §B11):
// - errores: aplica `sttErrorPolicy` (reabrir, reintentar con espera, degradar). Antes de cambiar de flujo avisa
//   (`onDiscontinuity`) para que el segmentador corte lo pendiente: el reloj del flujo nuevo empieza de cero.
// - rotación preventiva: a los 235 min abre un flujo nuevo EN PARALELO (recibe el mismo audio) y, en el siguiente corte
//   de segmento del viejo, cambia a él. De lo que el nuevo ya había dicho se descarta lo que cubre el corte (tokens
//   originales que terminan antes del fin del segmento cortado y la traducción que los acompaña): sin huecos ni
//   duplicados en los subtítulos.
import { type SttErrorAction, sttErrorPolicy } from '../engines/soniox/errors';
import type { EngineError, SttTokens, SttTranslateStream } from '../engines/types';

/** Soniox corta un flujo a los 300 min (413); se rota antes (§8.7). */
export const ROTATE_AFTER_MS = 235 * 60_000;
/** Desfase entre el audio enviado y el reloj de pared a partir del cual empieza otro tramo (micro silenciado, cortes). */
export const CLOCK_GAP_MS = 400;
const SAMPLES_PER_MS = 16;
/** Un flujo reabierto tiene que aguantar esto para que se olviden sus fallos (si no, uno que se cae enseguida
 * reintentaría cada 0,5 s para siempre en vez de pasar a `degraded`). */
export const HEALTHY_AFTER_MS = 30_000;

export type SupervisorState = 'ok' | 'retrying' | 'degraded' | 'down-all';

export interface SttSupervisorOptions {
  key: string;
  open: () => Promise<SttTranslateStream>;
  onTokens: (t: SttTokens) => void;
  /** Hora de pared de la primera muestra del flujo activo (null mientras no la haya). */
  onStreamStart: (wallMs: number | null) => void;
  /** El flujo activo va a cambiar sin rotación ordenada (error): cortar lo pendiente. */
  onDiscontinuity?: () => void;
  onState?: (s: SupervisorState) => void;
  onError?: (e: EngineError, action: SttErrorAction) => void;
  now?: () => number;
  uplinkMs: number;
  rotateAfterMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

interface Slot {
  stream: SttTranslateStream;
  openedAt: number;
  startWall: number | null;
  /** Audio enviado (ms del flujo) y, por tramos, a qué hora de pared equivale el ms 0 (ordenado por `fromMs`). */
  sentMs: number;
  clock: { fromMs: number; startWall: number }[];
  /** Solo en el flujo nuevo de una rotación: lo que dice antes del cambio. */
  buffer: SttTokens[] | null;
  dead: boolean;
}

/** Tramo del reloj al que pertenece `streamMs`: el último que empieza antes (un token acaba donde acaba su audio). */
function slotStart(s: Slot, streamMs: number): number | null {
  let start = s.startWall;
  for (const c of s.clock) if (c.fromMs < streamMs || c.fromMs === 0) start = c.startWall;
  return start;
}

export class SttSupervisor {
  private active: Slot | null = null;
  private pending: Slot | null = null;
  private failures = 0;
  private state: SupervisorState = 'ok';
  private paused = false;
  private closed = false;
  private retryTimer: unknown = null;
  /** Tras una rotación, hasta ver un original posterior al corte se descarta lo que llega. */
  private dropUntilWall: number | null = null;
  rotations = 0;
  reopens = 0;
  private readonly now: () => number;

  constructor(private readonly o: SttSupervisorOptions) {
    this.now = o.now ?? Date.now;
  }

  get status(): SupervisorState {
    return this.state;
  }

  get rotating(): boolean {
    return this.pending !== null;
  }

  async start(): Promise<void> {
    this.active = await this.openSlot(false);
  }

  write(pcm: Int16Array, wallMs: number): void {
    for (const s of [this.active, this.pending]) {
      if (!s || s.dead) continue;
      if (s.startWall === null) {
        s.startWall = wallMs;
        s.clock = [{ fromMs: 0, startWall: wallMs }];
        if (s === this.active) this.o.onStreamStart(wallMs);
      }
      // El reloj de Soniox cuenta audio, no tiempo: si hubo un hueco sin enviar, desde aquí el origen es otro.
      // En pausa el flujo descarta el audio: no cuenta como enviado.
      if (!this.paused) {
        const last = s.clock.at(-1);
        if (last && Math.abs(wallMs - (last.startWall + s.sentMs)) > CLOCK_GAP_MS)
          s.clock.push({ fromMs: s.sentMs, startWall: wallMs - s.sentMs });
        s.sentMs += pcm.length / SAMPLES_PER_MS;
      }
      s.stream.write(pcm);
    }
  }

  /** Hora de pared del ms 0 del flujo activo para un token del ms `streamMs` (cambia tras cada hueco de audio). */
  startWallAt(streamMs: number): number | null {
    return this.active ? slotStart(this.active, streamMs) : null;
  }

  pause(): void {
    this.paused = true;
    this.active?.stream.pause();
    this.pending?.stream.pause();
  }

  resume(): void {
    this.paused = false;
    this.active?.stream.resume();
    this.pending?.stream.resume();
  }

  /** Temporizador: ¿toca rotar? Abre el flujo nuevo en paralelo. */
  tick(): void {
    if (this.closed || this.pending || !this.active || this.state !== 'ok') return;
    if (this.now() - this.active.openedAt < (this.o.rotateAfterMs ?? ROTATE_AFTER_MS)) return;
    void this.openSlot(true).then(
      (slot) => {
        if (this.closed) void slot.stream.close();
        else this.pending = slot;
      },
      () => undefined, // se reintentará en el siguiente tick
    );
  }

  /** El segmentador de este flujo acaba de cortar un segmento que termina en `srcEndWallMs`: momento de rotar. */
  onSegmentCut(srcEndWallMs: number): void {
    const next = this.pending;
    if (!next || next.startWall === null) return;
    const old = this.active;
    this.pending = null;
    this.active = next;
    this.rotations += 1;
    if (old) void old.stream.close().catch(() => undefined);
    this.o.onStreamStart(next.startWall);
    this.dropUntilWall = srcEndWallMs;
    const buffered = next.buffer ?? [];
    next.buffer = null;
    for (const t of buffered) this.deliver(next, t);
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.retryTimer !== null) (this.o.clearTimer ?? clearTimeout)(this.retryTimer as NodeJS.Timeout);
    await Promise.all([this.active, this.pending].map((s) => s?.stream.close().catch(() => undefined)));
  }

  private async openSlot(asPending: boolean): Promise<Slot> {
    const stream = await this.o.open();
    const slot: Slot = {
      stream,
      openedAt: this.now(),
      startWall: null,
      sentMs: 0,
      clock: [],
      buffer: asPending ? [] : null,
      dead: false,
    };
    if (this.paused) stream.pause();
    stream.on('tokens', (t) => {
      if (slot.dead) return;
      if (slot.buffer) slot.buffer.push(t);
      else if (slot === this.active) this.deliver(slot, t);
    });
    stream.on('error', (e) => this.onStreamError(slot, e));
    return slot;
  }

  private deliver(slot: Slot, t: SttTokens): void {
    if (this.dropUntilWall === null || slot.startWall === null) {
      this.o.onTokens(t);
      return;
    }
    const cut = this.dropUntilWall;
    const wall = (ms: number) => (slotStart(slot, ms) ?? 0) + ms - this.o.uplinkMs;
    const kept = t.original.filter((x) => wall(x.endMs) > cut);
    // Todo lo de esta respuesta ya estaba en el segmento cortado: fuera, también su traducción. (Si la traducción de
    // lo posterior al corte llega sola, sin originales, se pierde: como mucho unas palabras, una vez cada 235 min.)
    if (kept.length === 0) return;
    this.dropUntilWall = null;
    this.o.onTokens({ ...t, original: kept });
  }

  private setState(s: SupervisorState): void {
    if (this.state === s) return;
    this.state = s;
    this.o.onState?.(s);
  }

  private onStreamError(slot: Slot, e: EngineError): void {
    if (slot.dead || this.closed) return;
    slot.dead = true;
    void slot.stream.close().catch(() => undefined);
    if (slot === this.pending) {
      // Falló el flujo de la rotación: se descarta y se intentará en el siguiente tick.
      this.pending = null;
      return;
    }
    if (this.now() - slot.openedAt >= HEALTHY_AFTER_MS) this.failures = 0;
    this.failures += 1;
    const action = sttErrorPolicy(e, this.failures);
    this.o.onError?.(e, action);
    if (action.kind === 'degrade-all') {
      this.setState('down-all');
      return;
    }
    if (action.kind === 'degrade') {
      this.setState('degraded');
      return;
    }
    this.o.onDiscontinuity?.();
    this.o.onStreamStart(null);
    this.active = null;
    const delay = action.kind === 'reopen' ? 0 : action.delayMs;
    this.setState(action.kind === 'retry' && action.degrade ? 'degraded' : 'retrying');
    this.scheduleReopen(delay);
  }

  private scheduleReopen(delayMs: number): void {
    const set = this.o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    this.retryTimer = set(() => {
      this.retryTimer = null;
      if (this.closed) return;
      this.openSlot(false).then(
        (slot) => {
          if (this.closed) {
            void slot.stream.close();
            return;
          }
          this.active = slot;
          this.reopens += 1;
          this.setState('ok');
        },
        (err: unknown) => {
          // No se pudo ni abrir: cuenta como otro fallo.
          this.onStreamError(
            {
              stream: { close: async () => undefined } as SttTranslateStream,
              openedAt: 0,
              startWall: null,
              sentMs: 0,
              clock: [],
              buffer: null,
              dead: false,
            },
            { engine: 'soniox', code: 'open_failed', message: (err as Error).message, retryable: true },
          );
        },
      );
    }, delayMs);
  }
}
