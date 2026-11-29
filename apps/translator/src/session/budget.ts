// Freno global de gasto (BRIEFING §8.9): si el coste de IA acumulado del día en este worker supera
// `AI_DAILY_BUDGET_USD`, las sesiones NUEVAS arrancan en `captionsOnly` y se registra un error. Las que ya están en
// directo siguen como estaban (no se corta a un guía a mitad de visita).
// "Día" = fecha UTC (Fly.io corre en UTC). Lleva la cuenta de las sesiones de hoy, vivas o terminadas.

export interface CostSource {
  /** Coste total de la sesión hasta ahora (directo + precalentado). */
  costUsd(): number;
}

export class DailyBudget {
  private day: string;
  private readonly sessions = new Map<string, CostSource>();
  /** Lo gastado hoy por sesiones que ya no se siguen (sustituidas por otra con el mismo id). */
  private settled = 0;

  constructor(
    readonly limitUsd: number,
    private readonly now: () => number = Date.now,
  ) {
    this.day = this.today();
  }

  private today(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  private roll(): void {
    const d = this.today();
    if (d === this.day) return;
    this.day = d;
    this.sessions.clear();
    this.settled = 0;
  }

  track(sessionId: string, source: CostSource): void {
    this.roll();
    const prev = this.sessions.get(sessionId);
    if (prev) this.settled += prev.costUsd();
    this.sessions.set(sessionId, source);
  }

  spentTodayUsd(): number {
    this.roll();
    let total = this.settled;
    for (const s of this.sessions.values()) total += s.costUsd();
    return total;
  }

  /** ¿Hay que arrancar la próxima sesión solo con subtítulos? (límite 0 = sin freno). */
  exhausted(): boolean {
    return this.limitUsd > 0 && this.spentTodayUsd() >= this.limitUsd;
  }
}
