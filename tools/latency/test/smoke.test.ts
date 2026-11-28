import { describe, expect, it } from 'vitest';
import * as mod from '../src/index';

describe('@radioguia/latency', () => {
  it('exporta su nombre de paquete', () => {
    expect(mod.packageName).toBe('@radioguia/latency');
  });
});
