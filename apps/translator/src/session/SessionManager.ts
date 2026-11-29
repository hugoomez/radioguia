// Gestor de sesiones: una TourSession por sessionId, `start` idempotente y apagado ordenado.
import type { StartSessionRequest } from '@radioguia/contracts';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import { isTerminal, type SessionState, type StopReason, type TourSession } from './TourSession';

export type SessionFactory = (
  req: StartSessionRequest,
  onStateChange: (session: TourSession, from: SessionState, to: SessionState) => void,
) => TourSession;

const STATES: SessionState[] = ['starting', 'live', 'paused', 'ending', 'ended', 'error'];
/** Sesiones terminadas que se conservan para `stats` antes de olvidarlas. */
const MAX_FINISHED_KEPT = 50;

export class SessionManager {
  private readonly sessions = new Map<string, TourSession>();
  private closing = false;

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
    const session = this.factory(req, () => this.refreshGauge());
    this.sessions.delete(req.sessionId);
    this.sessions.set(req.sessionId, session);
    this.prune();
    this.refreshGauge();
    session.start().catch((err: unknown) => this.log.error({ err, sessionId: req.sessionId }, 'start falló'));
    return { state: 'starting', created: true };
  }

  /** Devuelve false si la sesión no existe. No espera al vaciado de colas. */
  stop(sessionId: string, reason: StopReason): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.stop(reason).catch((err: unknown) => this.log.error({ err, sessionId }, 'stop falló'));
    return true;
  }

  /** SIGTERM: termina todas las sesiones (vacía colas y envía resúmenes). */
  async shutdown(reason: StopReason = 'admin'): Promise<void> {
    this.closing = true;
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
