import { describe, expect, it } from 'vitest';
import * as mod from '../src/index';

describe('@radioguia/contracts', () => {
  it('exporta su nombre de paquete y la versión de contratos', () => {
    expect(mod.packageName).toBe('@radioguia/contracts');
    expect(mod.CONTRACTS_VERSION).toBe(1);
  });
});
