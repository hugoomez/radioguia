import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { packageName, REQUIRED_COMPILER_OPTIONS } from '../src/index';

describe('@radioguia/config', () => {
  it('exporta su nombre de paquete', () => {
    expect(packageName).toBe('@radioguia/config');
  });

  it('tsconfig.base.json mantiene las opciones obligatorias', () => {
    const base = JSON.parse(readFileSync(new URL('../tsconfig.base.json', import.meta.url), 'utf8'));
    for (const [k, v] of Object.entries(REQUIRED_COMPILER_OPTIONS)) {
      expect(base.compilerOptions[k], k).toBe(v);
    }
  });
});
