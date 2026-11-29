// Formatos de cifras de la marca: coma decimal en español, cifras para JetBrains Mono tabular.
import type { Lang } from '@radioguia/contracts';
import { LAG, LANG_META } from './constants';

const one = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const zero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });

/** 1834 → "1,8 s". */
export function formatLag(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  return `${one.format(ms / 1000)} s`;
}

/** Céntimos de dólar con una cifra decimal por debajo de 10 ¢: 0.031 → "3,1 ¢"; 0.42 → "42 ¢". */
export function formatCents(usd: number): string {
  const c = usd * 100;
  return `${c < 10 ? one.format(c) : zero.format(c)} ¢`;
}

/** Segundos → "01:12" o "1:02:05". */
export function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(r).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type LagLevel = 'idle' | 'ok' | 'warn' | 'bad';
/** Umbrales LAG de los contratos (§8.5): verde < 2,5 s, ámbar ≤ 4,5 s, rojo por encima. */
export function lagLevel(ms: number | null | undefined): LagLevel {
  if (ms == null || !Number.isFinite(ms)) return 'idle';
  if (ms < LAG.greenMaxMs) return 'ok';
  if (ms <= LAG.amberMaxMs) return 'warn';
  return 'bad';
}

export const endonym = (lang: Lang) => LANG_META[lang].endonym;
/** Color del idioma como valor CSS (`var(--lang-en)`). */
export const langColor = (lang: Lang) => `var(${LANG_META[lang].colorVar})`;
