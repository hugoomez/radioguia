import { describe, expect, it } from 'vitest';
import type { ListenerStatus, MockScenario } from '../src/index';
import * as mod from '../src/index';

describe('@radioguia/realtime-client', () => {
  it('exporta su nombre de paquete', () => {
    expect(mod.packageName).toBe('@radioguia/realtime-client');
  });

  it('los tipos de la API congelada se pueden importar', () => {
    const status: ListenerStatus = 'waiting_guide';
    const scenario: MockScenario = 'demo';
    expect([status, scenario]).toEqual(['waiting_guide', 'demo']);
  });
});
