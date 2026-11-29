// TTS perezoso (BRIEFING §3.5; plan B §B06): se transcribe y traduce siempre, pero solo hay voz en los idiomas con
// ≥ 1 oyente. Al llegar el primer oyente de un idioma se abre su voz; tras 2 min sin oyentes, se cierra.
// - `captionsOnly` (cuota agotada) → nunca hay voz.
// - `lazyTts: false` (demo) → siempre hay voz en todos los idiomas configurados.
// Lógica pura con reloj inyectable: la E/S (abrir y cerrar el TtsLane) la hace LiveKitIo con los cambios que devuelve.
import type { Lang, TargetLang } from '@radioguia/contracts';

export const LAZY_TTS_IDLE_MS = 120_000;

export interface LazyTtsOptions {
  langs: readonly TargetLang[];
  lazy: boolean;
  captionsOnly: boolean;
  now?: () => number;
  idleMs?: number;
}

export interface LazyTtsChange {
  lang: TargetLang;
  active: boolean;
  reason: 'start' | 'listener' | 'idle';
}

export class LazyTts {
  private readonly active = new Map<TargetLang, boolean>();
  /** Desde cuándo un idioma activo no tiene oyentes. */
  private readonly emptySince = new Map<TargetLang, number>();
  private readonly now: () => number;
  private readonly idleMs: number;

  constructor(private readonly opts: LazyTtsOptions) {
    this.now = opts.now ?? Date.now;
    this.idleMs = opts.idleMs ?? LAZY_TTS_IDLE_MS;
    for (const l of opts.langs) this.active.set(l, false);
  }

  /** Estado inicial: sin perezoso (y sin captionsOnly) todos activos; con perezoso, ninguno hasta que haya oyentes. */
  start(): LazyTtsChange[] {
    if (this.opts.captionsOnly || this.opts.lazy) return [];
    return this.opts.langs.map((lang) => this.set(lang, true, 'start')).filter((c) => c !== null);
  }

  isActive(lang: TargetLang): boolean {
    return this.active.get(lang) === true;
  }

  /** Con los oyentes actuales: abre los idiomas que tienen alguno; marca el inicio del vacío en los que no. */
  update(counts: Partial<Record<Lang, number>>): LazyTtsChange[] {
    if (this.opts.captionsOnly || !this.opts.lazy) return [];
    const now = this.now();
    const changes: LazyTtsChange[] = [];
    for (const lang of this.opts.langs) {
      const n = counts[lang] ?? 0;
      if (n > 0) {
        this.emptySince.delete(lang);
        const c = this.set(lang, true, 'listener');
        if (c) changes.push(c);
      } else if (this.isActive(lang) && !this.emptySince.has(lang)) {
        this.emptySince.set(lang, now);
      }
    }
    return changes;
  }

  /** Temporizador: cierra los idiomas que llevan `idleMs` sin oyentes. */
  tick(): LazyTtsChange[] {
    if (this.opts.captionsOnly || !this.opts.lazy) return [];
    const now = this.now();
    const changes: LazyTtsChange[] = [];
    for (const [lang, since] of this.emptySince) {
      if (now - since < this.idleMs) continue;
      this.emptySince.delete(lang);
      const c = this.set(lang, false, 'idle');
      if (c) changes.push(c);
    }
    return changes;
  }

  private set(lang: TargetLang, active: boolean, reason: LazyTtsChange['reason']): LazyTtsChange | null {
    if (this.isActive(lang) === active) return null;
    this.active.set(lang, active);
    return { lang, active, reason };
  }
}
