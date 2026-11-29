import { describe, expect, it } from 'vitest';
import { parseGlossaryCsv, splitCsvLine } from './glossary-csv';

describe('glosario en CSV', () => {
  it('comillas, comas dentro de comillas y comilla escapada', () => {
    expect(splitCsvLine('a,"b, c","d ""e"""', ',')).toEqual(['a', 'b, c', 'd "e"']);
  });

  it('cabecera term,kind,en,fr,de con separador coma y BOM', () => {
    const terms = parseGlossaryCsv(
      '﻿term,kind,en,fr,de\nCámara Santa,place,Holy Chamber,Chambre sainte,Heilige Kammer\nAlfonso II,person,,,\n',
    );
    expect(terms).toEqual([
      {
        term: 'Cámara Santa',
        kind: 'place',
        translations: { en: 'Holy Chamber', fr: 'Chambre sainte', de: 'Heilige Kammer' },
      },
      { term: 'Alfonso II', kind: 'person', translations: {} },
    ]);
  });

  it('punto y coma (Excel en español), columnas en otro orden y sin kind', () => {
    const terms = parseGlossaryCsv('de;term;en\r\nEngelskreuz;Cruz de los Ángeles;Cross of the Angels\r\n');
    expect(terms).toEqual([
      { term: 'Cruz de los Ángeles', kind: 'other', translations: { de: 'Engelskreuz', en: 'Cross of the Angels' } },
    ]);
  });

  it('sin columna term o con kind inválido → VALIDATION', () => {
    expect(() => parseGlossaryCsv('nombre,en\nX,Y')).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
    expect(() => parseGlossaryCsv('term,kind\nX,planeta')).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
    expect(() => parseGlossaryCsv('')).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
  });
});
