import { describe, expect, it } from 'vitest';
import { newId, normalizeTerm, packageName } from '../src/index';

describe('@radioguia/db', () => {
  it('exporta su nombre de paquete', () => {
    expect(packageName).toBe('@radioguia/db');
  });

  it('normalizeTerm quita tildes, pasa a minúsculas y colapsa espacios', () => {
    expect(normalizeTerm('  Cámara   Santa ')).toBe('camara santa');
    expect(normalizeTerm('camara santa')).toBe(normalizeTerm('Cámara Santa'));
    expect(normalizeTerm('Cruz de los Ángeles')).toBe('cruz de los angeles');
    expect(normalizeTerm('Uría\tcalle')).toBe('uria calle');
  });

  it('newId genera nanoid(12) en minúsculas y dígitos', () => {
    for (let i = 0; i < 100; i++) expect(newId()).toMatch(/^[a-z0-9]{12}$/);
  });
});
