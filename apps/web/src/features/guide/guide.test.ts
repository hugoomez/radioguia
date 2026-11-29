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

describe('LagChart', () => {
  it('separa las etiquetas del final de las líneas al menos 16 px', async () => {
    const { spreadLabels } = await import('./LagChart');
    const out = spreadLabels([100, 102, 104], 16, 10, 220);
    expect(out[1]! - out[0]!).toBeGreaterThanOrEqual(16);
    expect(out[2]! - out[1]!).toBeGreaterThanOrEqual(16);
  });
  it('cada idioma tiene un trazo distinto (segunda codificación además del color)', async () => {
    const { DASH } = await import('./LagChart');
    expect(new Set(Object.values(DASH)).size).toBe(Object.keys(DASH).length);
  });
});

describe('consola: ¿puedo seguir hablando?', () => {
  it('pide esperar si el guía calla y una traducción aún suena', async () => {
    const { consoleStatus } = await import('./LiveConsole');
    const base = { status: 'live' as const, alert: 'none', lagHigh: false, speaking: false };
    expect(consoleStatus({ ...base, playing: ['fr'] }).title).toBe('Espera un momento: el francés aún suena.');
    expect(consoleStatus({ ...base, playing: ['en', 'de'] }).title).toBe(
      'Espera un momento: el inglés y el alemán aún suenan.',
    );
    expect(consoleStatus({ ...base, speaking: true, playing: ['fr'] }).title).toBe('Sigue hablando.');
    expect(consoleStatus({ ...base, lagHigh: true, playing: [] }).tone).toBe('wait');
    expect(consoleStatus({ ...base, status: 'worker_down', playing: [] }).tone).toBe('bad');
  });
});
