/** Textos del oyente en 6 idiomas. Dueño: C (ver docs/plans/ownership.json). */
import { de } from './de';
import { en } from './en';
import { es, type MessageKey, type Messages } from './es';
import { fr } from './fr';
import { it } from './it';
import { pt } from './pt';

export const packageName = '@radioguia/i18n' as const;

export type Locale = 'es' | 'en' | 'fr' | 'de' | 'it' | 'pt';
export type { MessageKey, Messages };

export const LOCALES: readonly Locale[] = ['es', 'en', 'fr', 'de', 'it', 'pt'];
export const MESSAGES: Record<Locale, Messages> = { es, en, fr, de, it, pt };

/** Variables `{nombre}` que aparecen en un texto. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();
}

/**
 * Texto traducido: `t('fr', 'join.start')` → "Commencer l’écoute". Interpola `{var}`; si falta una variable, la
 * deja tal cual (se ve en la revisión, no rompe la página).
 */
export function t(lang: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const text = (MESSAGES[lang] ?? es)[key] ?? es[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** `t` atado a un idioma (para componentes). */
export function translator(lang: Locale) {
  return (key: MessageKey, vars?: Record<string, string | number>) => t(lang, key, vars);
}

/** Idioma de la interfaz a partir de una etiqueta BCP 47 (`navigator.language`): "fr-CA" → "fr"; si no, null. */
export function matchLocale(tag: string | null | undefined): Locale | null {
  const base = tag?.toLowerCase().split(/[-_]/)[0];
  return base && (LOCALES as readonly string[]).includes(base) ? (base as Locale) : null;
}
