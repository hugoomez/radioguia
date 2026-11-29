import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { buildCsp, securityHeaders } from './csp';

const directive = (csp: string, name: string) =>
  csp
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) ?? [];

describe('cabeceras de seguridad', () => {
  it('CSP: LiveKit Cloud y la URL configurada en connect-src; nada de frames ni objetos', () => {
    const csp = buildCsp({ livekitUrl: 'wss://radioguia-demo-abc.livekit.cloud' });
    expect(directive(csp, 'connect-src')).toEqual(
      expect.arrayContaining(["'self'", 'wss://*.livekit.cloud', 'wss://radioguia-demo-abc.livekit.cloud']),
    );
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'object-src')).toEqual(["'none'"]);
    expect(directive(csp, 'media-src')).toEqual(expect.arrayContaining(['blob:', 'mediastream:']));
    expect(directive(csp, 'script-src')).not.toContain("'unsafe-eval'");
  });

  it('CSP local: ws://localhost:7880 y unsafe-eval solo en desarrollo', () => {
    const csp = buildCsp({ livekitUrl: 'ws://localhost:7880', dev: true });
    expect(directive(csp, 'connect-src')).toEqual(
      expect.arrayContaining(['ws://localhost:7880', 'http://localhost:7880']),
    );
    expect(directive(csp, 'script-src')).toContain("'unsafe-eval'");
  });

  it('Permissions-Policy, Referrer-Policy y nosniff', () => {
    const h = Object.fromEntries(securityHeaders().map((x) => [x.key, x.value]));
    expect(h['Permissions-Policy']).toContain('microphone=(self)');
    expect(h['Permissions-Policy']).toContain('screen-wake-lock=(self)');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(h['X-Content-Type-Options']).toBe('nosniff');
  });

  it('next.config aplica las cabeceras a todas las rutas', async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    expect(rules[0]?.source).toBe('/:path*');
    expect(rules[0]?.headers.map((h) => h.key)).toContain('Content-Security-Policy');
  });
});
