import { JoinCodeSchema } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { generateJoinCode, normalizeJoinCode, randomJoinCode } from './join-code';

describe('códigos de acceso', () => {
  it('1 000 códigos válidos y sin caracteres ambiguos', () => {
    for (let i = 0; i < 1000; i++) {
      const code = randomJoinCode();
      expect(JoinCodeSchema.safeParse(code).success).toBe(true);
      expect(code).not.toMatch(/[0O1IL]/);
    }
  });

  it('generateJoinCode reintenta si el código está ocupado', async () => {
    let calls = 0;
    const code = await generateJoinCode(async () => {
      calls += 1;
      return calls < 3;
    });
    expect(calls).toBe(3);
    expect(JoinCodeSchema.safeParse(code).success).toBe(true);
    await expect(generateJoinCode(async () => true, 5)).rejects.toThrow();
  });

  it('normalizeJoinCode acepta minúsculas y espacios', () => {
    expect(normalizeJoinCode('  oviedo ')).toBe('OVIEDO');
    expect(normalizeJoinCode('abc')).toBeNull();
    expect(normalizeJoinCode('ABC-12')).toBeNull();
  });
});
