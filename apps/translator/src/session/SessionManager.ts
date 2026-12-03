// Gestor de sesiones: una TourSession por sessionId, `start` idempotente y apagado ordenado.
import type { StartSessionRequest } from '@radioguia/contracts';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import { isTerminal, type SessionState, type StopReason, type TourSession } from './TourSession';

export type SessionFactory = (
  req: StartSessionRequest,
  onStateChange: (session: TourSession, from: SessionState, to: SessionState) => void,
  onRejoin: (session: TourSession) => void,
) => TourSession;

const STATES: SessionState[] = ['starting', 'live', 'paused', 'ending', 'ended', 'error'];
/** Sesiones terminadas que se conservan para `stats` antes de olvidarlas. */
const MAX_FINISHED_KEPT = 50;
/** Espera antes de volver a una sala perdida: 0,5, 1, 2, 4, 8, 16 s. */
export const REJOIN_BASE_MS = 500;

export class SessionManager {
  private readonly sessions = new Map<string, TourSession>();
  private closing = false;
  private readonly rejoining = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly factory: SessionFactory,
    private readonly log: Logger,
    private readonly metrics?: Metrics,
  ) {
    this.refreshGauge();
  }

  get(sessionId: string): TourSession | undefined {
    return this.sessions.get(sessionId);
  }

  /** Sesiones no terminadas. */
  activeCount(): number {
    let n = 0;
    for (const s of this.sessions.values()) if (!isTerminal(s.state)) n++;
    return n;
  }

  get isClosing(): boolean {
    return this.closing;
  }

  /**
   * Idempotente por sessionId: si ya hay una sesión viva, devuelve su estado sin crear otra.
   * Si la anterior terminó (ended | error), arranca una nueva (recuperación tras reinicio o fallo).
   */
  start(req: StartSessionRequest): { state: 'starting' | 'live'; created: boolean } {
    const existing = this.sessions.get(req.sessionId);
    if (existing && !isTerminal(existing.state)) {
      const live = existing.state === 'live' || existing.state === 'paused';
      return { state: live ? 'live' : 'starting', created: false };
    }
    this.cancelRejoin(req.sessionId);
    this.launch(req, existing?.wasPaused ?? false, 0);
    return { state: 'starting', created: true };
  }

  private launch(req: StartSessionRequest, paused: boolean, rejoins: number): void {
    const session = this.factory(
      req,
      () => this.refreshGauge(),
      (s) => this.rejoinLater(s),
    );
    session.wasPaused = paused;
    session.rejoins = rejoins;
    this.sessions.delete(req.sessionId);
    this.sessions.set(req.sessionId, session);
    this.prune();
    this.refreshGauge();
    session.start().catch((err: unknown) => this.log.error({ err, sessionId: req.sessionId }, 'start falló'));
  }

  /** LiveKit nos sacó de la sala: otra sesión igual, salvo que mientras tanto la paren o la web la arranque. */
  private rejoinLater(lost: TourSession): void {
    if (this.closing || this.sessions.get(lost.id) !== lost) return;
    const wait = REJOIN_BASE_MS * 2 ** lost.rejoins;
    this.log.warn({ sessionId: lost.id, attempt: lost.rejoins + 1, waitMs: wait }, 'vuelvo a la sala');
    const timer = setTimeout(() => {
      this.rejoining.delete(lost.id);
      if (this.closing || this.sessions.get(lost.id) !== lost) return;
      this.launch(lost.req, lost.wasPaused, lost.rejoins + 1);
    }, wait);
    this.rejoining.set(lost.id, timer);
  }

  private cancelRejoin(sessionId: string): void {
    const t = this.rejoining.get(sessionId);
    if (t) clearTimeout(t);
    this.rejoining.delete(sessionId);
  }

  /** Devuelve false si la sesión no existe. No espera al vaciado de colas. */
  stop(sessionId: string, reason: StopReason): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.cancelRejoin(sessionId);
    session.stop(reason).catch((err: unknown) => this.log.error({ err, sessionId }, 'stop falló'));
    return true;
  }

  /** SIGTERM: termina todas las sesiones (vacía colas y envía resúmenes). */
  async shutdown(reason: StopReason = 'admin'): Promise<void> {
    this.closing = true;
    for (const id of [...this.rejoining.keys()]) this.cancelRejoin(id);
    await Promise.allSettled([...this.sessions.values()].map((s) => s.stop(reason)));
  }

  private prune(): void {
    const finished = [...this.sessions.entries()].filter(([, s]) => isTerminal(s.state));
    for (const [id] of finished.slice(0, Math.max(0, finished.length - MAX_FINISHED_KEPT))) this.sessions.delete(id);
  }

  private refreshGauge(): void {
    if (!this.metrics) return;
    const counts = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<SessionState, number>;
    for (const s of this.sessions.values()) counts[s.state] += 1;
    for (const state of STATES) this.metrics.sessions.set({ state }, counts[state]);
  }
}
