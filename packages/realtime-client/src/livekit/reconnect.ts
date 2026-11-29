// Reintentos de conexión tras una desconexión no pedida (BRIEFING §2.4, plan A12 §2):
// esperas de 0,5 / 1 / 2 / 4 / 8 s y luego cada 10 s mientras la pestaña esté visible. Cada intento pide un
// token nuevo (con el mismo anonId) y vuelve a entrar; lo hace la función `attempt` que da el driver.
export const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000] as const;
export const RECONNECT_STEADY_MS = 10_000;

export function reconnectDelay(attempt: number): number {
  return RECONNECT_DELAYS_MS[attempt - 1] ?? RECONNECT_STEADY_MS;
}

export interface ReconnectOptions {
  /** Intenta volver a entrar. true = conectado. */
  attempt: () => Promise<boolean>;
  /** Se puede reintentar ahora (pestaña visible, red disponible…). */
  canRetry: () => boolean;
  onAttempt?: (n: number) => void;
  onRecovered?: () => void;
}

export class Reconnector {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private running = false;
  private busy = false;

  constructor(private readonly opts: ReconnectOptions) {}

  get active(): boolean {
    return this.running;
  }

  get attempt(): number {
    return this.attempts;
  }

  /** Empieza la secuencia (si no estaba ya en marcha). */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.attempts = 0;
    this.scheduleNext();
  }

  /** Reintenta ya (p. ej. al volver la red o la pestaña), sin perder la cuenta de intentos. */
  kick(): void {
    if (!this.running || this.busy) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.run();
  }

  stop(): void {
    this.running = false;
    this.attempts = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private scheduleNext(): void {
    if (!this.running) return;
    const delay = reconnectDelay(this.attempts + 1);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delay);
  }

  private async run(): Promise<void> {
    if (!this.running || this.busy) return;
    if (!this.opts.canRetry()) {
      // Pestaña oculta o sin red: se espera al siguiente `kick` (visible/online) o al próximo turno.
      this.scheduleNext();
      return;
    }
    this.busy = true;
    this.attempts += 1;
    this.opts.onAttempt?.(this.attempts);
    let ok = false;
    try {
      ok = await this.opts.attempt();
    } catch {
      ok = false;
    }
    this.busy = false;
    if (!this.running) return;
    if (ok) {
      this.stop();
      this.opts.onRecovered?.();
    } else {
      this.scheduleNext();
    }
  }
}
