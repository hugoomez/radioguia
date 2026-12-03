// Condensación ligera por reglas (BRIEFING §8.5), solo en N2/N3:
//  1. muletillas al inicio del segmento, por idioma, solo si van seguidas de coma;
//  2. repeticiones inmediatas de palabras ("the the");
//  3. frases de relleno entre comas (traducción de "como os decía").
// Nunca toca cifras, fechas ni términos del glosario: lo que contenga un dígito o se solape con un término se deja.
import type { TargetLang } from '@radioguia/contracts';

const LEADING_FILLERS: Record<TargetLang, string[]> = {
  en: ['okay so', 'you know', 'well', 'so'],
  fr: ['alors', 'donc', 'bon', 'euh'],
  de: ['na ja', 'also', 'äh'],
  it: ['allora', 'dunque', 'ehm'],
  pt: ['então', 'pois', 'bem'],
};

const HESITATIONS = new Set(['euh', 'äh', 'ehm']);

const FILLER_PHRASES: Record<TargetLang, string[]> = {
  en: ['as I was saying', 'as I said', 'as I told you'],
  fr: ['comme je vous disais', 'comme je disais', 'comme je vous le disais'],
  de: ['wie ich schon sagte', 'wie ich sagte', 'wie gesagt'],
  it: ['come vi dicevo', 'come dicevo'],
  pt: ['como vos dizia', 'como eu dizia', 'como dizia'],
};

export interface CondenseResult {
  text: string;
  savedChars: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rangos [inicio, fin) del texto ocupados por términos protegidos (glosario, ignorando mayúsculas). */
function protectedRanges(text: string, terms: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  const lower = text.toLowerCase();
  for (const t of terms) {
    const term = t.trim().toLowerCase();
    if (!term) continue;
    let from = 0;
    for (;;) {
      const at = lower.indexOf(term, from);
      if (at === -1) break;
      out.push([at, at + term.length]);
      from = at + term.length;
    }
  }
  return out;
}

const overlaps = (ranges: [number, number][], a: number, b: number) => ranges.some(([s, e]) => a < e && b > s);

function capitalizeFirst(s: string): string {
  const m = s.match(/^(\s*["'«“(]?)(\p{Ll})/u);
  if (!m || m[1] === undefined || m[2] === undefined) return s;
  return m[1] + m[2].toUpperCase() + s.slice(m[1].length + m[2].length);
}

export function condense(text: string, lang: TargetLang, protectedTerms: readonly string[] = []): CondenseResult {
  const original = text;
  let out = text;

  // 1. Muletilla al inicio (seguida de coma o espacio). Se repite por si hay dos ("well, so, …").
  for (let round = 0; round < 2; round++) {
    const prot = protectedRanges(out, protectedTerms);
    let changed = false;
    for (const f of LEADING_FILLERS[lang]) {
      // Solo con coma detrás: "So far…", "Well into…" o "Bem perto…" son palabras normales (B26). Las vacilaciones
      // ("euh", "äh", "ehm") nunca lo son y se quitan también sin coma.
      const sep = HESITATIONS.has(f) ? '(?=[\\s,;:.!?…]|$)[\\s,;:]*' : '\\s*,[\\s,;:]*';
      const re = new RegExp(`^(\\s*)${escapeRe(f)}${sep}`, 'iu');
      const m = out.match(re);
      if (!m || overlaps(prot, 0, m[0].length)) continue;
      const rest = out.slice(m[0].length);
      if (!/[\p{L}\p{N}]/u.test(rest)) continue; // no dejar el segmento vacío
      out = capitalizeFirst(rest);
      changed = true;
      break;
    }
    if (!changed) break;
  }

  // 2. Repeticiones inmediatas de una palabra ("the the"); nunca si lleva cifras o es de un término. No en fr/de, donde
  //    pueden ser gramaticales ("vous vous trouvez", "die die Kirche baute") — B26.
  if (lang !== 'fr' && lang !== 'de') {
    const prot = protectedRanges(out, protectedTerms);
    // Límites Unicode a mano: `\b` de JS solo entiende letras ASCII ("été été" no casaría).
    const re = /(?<![\p{L}\p{N}])(\p{L}+)(\s+)\1(?![\p{L}\p{N}])/giu;
    out = out.replace(re, (match, word: string, _sp: string, offset: number) => {
      if (overlaps(prot, offset, offset + match.length)) return match;
      return word;
    });
  }

  // 3. Frases de relleno entre comas ("We are, as I said, in Oviedo" → "We are in Oviedo") o antes del punto.
  for (const f of FILLER_PHRASES[lang]) {
    const between = new RegExp(`,\\s*${escapeRe(f)}\\s*,\\s*`, 'giu');
    const atEnd = new RegExp(`,\\s*${escapeRe(f)}\\s*(?=[.;:!?…]|$)`, 'giu');
    for (const [re, by] of [
      [between, ' '],
      [atEnd, ''],
    ] as const) {
      const prot = protectedRanges(out, protectedTerms);
      out = out.replace(re, (match: string, offset: number) =>
        overlaps(prot, offset, offset + match.length) ? match : by,
      );
    }
  }

  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?…])/g, '$1');
  // Garantía: nunca se pierde una cifra.
  const digits = (s: string) => (s.match(/\p{N}/gu) ?? []).join('');
  if (digits(out) !== digits(original)) out = original;
  return { text: out, savedChars: Math.max(0, original.length - out.length) };
}
