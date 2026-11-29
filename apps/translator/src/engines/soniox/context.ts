// `context` de Soniox (BRIEFING §8.3; docs.soniox.com/stt/concepts/context): general (clave/valor), text, terms y,
// solo en los flujos con traducción, translation_terms. Un término sin traducción para el idioma ⇒ source = target.
import type { GlossaryTerm, StartSessionRequest, TargetLang } from '@radioguia/contracts';

export interface SonioxContext {
  general: { key: string; value: string }[];
  text?: string;
  terms: string[];
  translation_terms?: { source: string; target: string }[];
}

/** Límite documentado: ~8 000 tokens (≈ 10 000 caracteres). Se recorta la descripción para no pasarse. */
export const CONTEXT_TEXT_MAX_CHARS = 4000;

export function buildContext(
  tour: StartSessionRequest['tourContext'],
  glossary: readonly Pick<GlossaryTerm, 'term' | 'translations'>[],
  lang: TargetLang | null,
): SonioxContext {
  const general = [
    { key: 'domain', value: 'Visita guiada turística a pie' },
    { key: 'city', value: tour.city.trim() ? `${tour.city.trim()}, España` : 'España' },
  ];
  if (tour.title.trim()) general.push({ key: 'topic', value: tour.title.trim() });

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const g of glossary) {
    const term = g.term.trim();
    if (!term || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    terms.push(term);
  }

  const ctx: SonioxContext = { general, terms };
  const text = tour.description.trim().slice(0, CONTEXT_TEXT_MAX_CHARS);
  if (text) ctx.text = text;
  if (lang) {
    ctx.translation_terms = terms.map((source) => {
      const g = glossary.find((x) => x.term.trim() === source);
      const target = g?.translations[lang]?.trim();
      return { source, target: target || source };
    });
  }
  return ctx;
}
