import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientIp, createRateLimiter, rateLimitExempt } from './rate-limit';

describe('rate limit', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('ventana deslizante: la petición n+1 dentro de la ventana → RATE_LIMITED; luego se libera', () => {
    const l = createRateLimiter(3, 60_000);
    for (let i = 0; i < 3; i++) l.check('ip', 1000 + i);
    expect(() => l.check('ip', 2000)).toThrow(expect.objectContaining({ code: 'RATE_LIMITED', status: 429 }));
    expect(() => l.check('otra', 2000)).not.toThrow();
    expect(() => l.check('ip', 61_001)).not.toThrow();
  });

  it('IP: primera de x-forwarded-for, si no x-real-ip', () => {
    expect(clientIp(new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } }))).toBe('1.2.3.4');
    expect(clientIp(new Request('http://x', { headers: { 'x-real-ip': '5.6.7.8' } }))).toBe('5.6.7.8');
  });

  it('exención de prueba de carga solo con LOADTEST_BYPASS_KEY y la misma clave', () => {
    const req = (k?: string) => new Request('http://x', { headers: k ? { 'x-loadtest-key': k } : {} });
    expect(rateLimitExempt(req('abc'))).toBe(false);
    vi.stubEnv('LOADTEST_BYPASS_KEY', 'clave-de-prueba');
    expect(rateLimitExempt(req())).toBe(false);
    expect(rateLimitExempt(req('otra'))).toBe(false);
    expect(rateLimitExempt(req('clave-de-prueba'))).toBe(true);
  });
});
