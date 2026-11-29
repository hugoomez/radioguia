/**
 * Forma normalizada de un término del glosario (columna `term_norm`): minúsculas, sin diacríticos y con los
 * espacios colapsados. "Cámara  Santa" y "camara santa" dan lo mismo, y el UNIQUE (tour_id, term_norm) lo impide.
 */
export function normalizeTerm(term: string): string {
  return term
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
