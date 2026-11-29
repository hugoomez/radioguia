// Importación de glosario en CSV (plan A19): cabecera `term,kind,en,fr,de,it,pt` (las columnas de idioma son
// opcionales y en cualquier orden). Separador `,` o `;` (Excel en español usa `;`). Comillas dobles RFC 4180.
import { GlossaryTermInputSchema, TARGET_LANGS } from '@radioguia/contracts';
import type { z } from 'zod';
import { apiError } from './http';

type Term = z.output<typeof GlossaryTermInputSchema>;

/** Divide una línea CSV respetando comillas ("a, b" y "" como comilla escapada). */
export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

export function parseGlossaryCsv(text: string): Term[] {
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  const head = lines.shift();
  if (!head) throw apiError('VALIDATION', 'El CSV está vacío');
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : ',';
  const cols = splitCsvLine(head, sep).map((c) => c.toLowerCase());
  const termIdx = cols.indexOf('term');
  if (termIdx < 0) throw apiError('VALIDATION', 'Falta la columna "term" en la cabecera');
  const kindIdx = cols.indexOf('kind');
  const langIdx = TARGET_LANGS.map((l) => [l, cols.indexOf(l)] as const).filter(([, i]) => i >= 0);
  return lines.map((line, n) => {
    const cells = splitCsvLine(line, sep);
    const translations: Record<string, string> = {};
    for (const [lang, i] of langIdx) if (cells[i]) translations[lang] = cells[i] as string;
    const parsed = GlossaryTermInputSchema.safeParse({
      term: cells[termIdx] ?? '',
      ...(kindIdx >= 0 && cells[kindIdx] ? { kind: cells[kindIdx] } : {}),
      translations,
    });
    if (!parsed.success) throw apiError('VALIDATION', `Fila ${n + 2} no válida`, parsed.error.issues);
    return parsed.data;
  });
}
