// `status` (BRIEFING §6.4): a 1 Hz y, además, en cuanto cambian `state` o `alert`. Se sondea cada 100 ms (barato:
// unos pocos idiomas) para detectar el cambio de `alert` sin esperar al segundo siguiente.
import type { StatusEvent } from '@radioguia/contracts';

export interface StatusPublisherOptions {
  getStatus: () => StatusEvent;
  publish: (s: StatusEvent) => Promise<unknown>;
  now?: () => number;
  intervalMs?: number;
  pollMs?: number;
}

export class StatusPublisher {
  private timer: NodeJS.Timeout | null = null;
  private last: { state: StatusEvent['state']; alert: StatusEvent['alert']; at: number } | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  published = 0;
  private readonly now: () => number;

  constructor(private readonly o: StatusPublisherOptions) {
    this.now = o.now ?? Date.now;
  }

  start(): void {
    this.timer ??= setInterval(() => this.poll(), this.o.pollMs ?? 100);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Publica si toca (1 s desde el último) o si cambió `state`/`alert`. */
  poll(): void {
    const s = this.o.getStatus();
    const due = !this.last || this.now() - this.last.at >= (this.o.intervalMs ?? 1000);
    const changed = !this.last || this.last.state !== s.state || this.last.alert !== s.alert;
    if (due || changed) this.send(s);
  }

  /** Publica ya (al cambiar oyentes, micro o modo de un idioma). */
  publishNow(): void {
    this.send(this.o.getStatus());
  }

  /** Espera a que salga lo último encolado (antes de salir de la sala). */
  async flush(): Promise<void> {
    await this.chain.catch(() => undefined);
  }

  private send(s: StatusEvent): void {
    this.last = { state: s.state, alert: s.alert, at: this.now() };
    this.published += 1;
    this.chain = this.chain.then(() => this.o.publish(s)).catch(() => undefined);
  }
}
