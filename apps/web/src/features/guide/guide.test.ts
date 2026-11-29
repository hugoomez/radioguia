import { describe, expect, it } from 'vitest';
import { maxLangs, normalizeTerm } from './copy';
import { duplicateKeys, mergeTerms, newRow, toInput } from './GlossaryTable';

describe('glosario', () => {
  it('normaliza sin mayúsculas, tildes ni espacios', () => {
    expect(normalizeTerm('  Cámara   SANTA ')).toBe('camara santa');
  });
  it('detecta duplicados insensibles a tildes y mayúsculas', () => {
    const a = newRow('Cámara Santa');
    const b = newRow('camara santa');
    const c = newRow('Santullano');
    expect([...duplicateKeys([a, b, c])]).toEqual([b.key]);
  });
  it('toInput descarta vacíos y duplicados y solo guarda idiomas del tour', () => {
    const rows = [
      newRow('Cámara Santa', 'place', { en: 'Holy Chamber', it: 'Camera Santa' }),
      newRow(''),
      newRow('CAMARA SANTA'),
    ];
    expect(toInput(rows, ['en', 'fr'])).toEqual([
      { term: 'Cámara Santa', kind: 'place', translations: { en: 'Holy Chamber' } },
    ]);
  });
  it('mergeTerms añade solo los nuevos', () => {
    const merged = mergeTerms([newRow('Naranco')], [newRow('naranco'), newRow('Lillo')]);
    expect(merged.map((r) => r.term)).toEqual(['Naranco', 'Lillo']);
  });
  it('idiomas por plan', () => {
    expect(maxLangs('guia')).toBe(3);
    expect(maxLangs('demo')).toBe(4);
  });
});
