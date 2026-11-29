// Control del guía y marcas de los oyentes (BRIEFING §6.4; plan B §B10):
// - `rg.control.v1` (solo del guía): `pause` (deja de enviar audio a Soniox, vacía el TTS, estado `paused`),
//   `resume`, `flush` (regla 6 del segmentador).
// - `rg.flag.v1` (oyentes): contador por idioma y total (`status.flagsTotal`). El cliente limita a 1 cada 5 s por
//   oyente (§6.4); aquí se aplica lo mismo por si un cliente no lo hace.
import type { ControlCommand, FlagEvent, TargetLang } from '@radioguia/contracts';

export const FLAG_MIN_INTERVAL_MS = 5000;

export interface ControlHandlers {
  pause(): void;
  resume(): void;
  flush(): void;
}

export class SessionControl {
  readonly flagsByLang: Partial<Record<TargetLang, number>> = {};
  flagsTotal = 0;
  ignoredFlags = 0;
  private readonly lastFlagAt = new Map<string, number>();

  constructor(
    private readonly handlers: ControlHandlers,
    private readonly langs: readonly TargetLang[],
    private readonly now: () => number = Date.now,
  ) {}

  handle(cmd: ControlCommand): void {
    if (cmd.action === 'pause') this.handlers.pause();
    else if (cmd.action === 'resume') this.handlers.resume();
    else this.handlers.flush();
  }

  /** Devuelve true si la marca cuenta (idioma de la sesión y fuera del intervalo mínimo de ese oyente). */
  flag(f: FlagEvent, from: string): boolean {
    if (!this.langs.includes(f.lang)) {
      this.ignoredFlags += 1;
      return false;
    }
    const now = this.now();
    const last = this.lastFlagAt.get(from);
    if (last !== undefined && now - last < FLAG_MIN_INTERVAL_MS) {
      this.ignoredFlags += 1;
      return false;
    }
    this.lastFlagAt.set(from, now);
    this.flagsByLang[f.lang] = (this.flagsByLang[f.lang] ?? 0) + 1;
    this.flagsTotal += 1;
    return true;
  }
}
