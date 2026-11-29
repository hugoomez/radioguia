import { describe, expect, it } from 'vitest';
import { guideProxy } from './guide-proxy';

describe('guideProxy', () => {
  it('redirige /app/** sin cookie a /entrar?next=', () => {
    const res = guideProxy(new Request('http://localhost:3000/app/tours/abc?x=1'));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get('location') ?? '');
    expect(loc.pathname).toBe('/entrar');
    expect(loc.searchParams.get('next')).toBe('/app/tours/abc?x=1');
  });

  it('deja pasar con cookie de sesión y fuera de /app', () => {
    const withCookie = new Request('http://localhost:3000/app', {
      headers: { cookie: 'better-auth.session_token=abc.def' },
    });
    expect(guideProxy(withCookie).headers.get('location')).toBeNull();
    expect(guideProxy(new Request('http://localhost:3000/application')).headers.get('location')).toBeNull();
    expect(guideProxy(new Request('http://localhost:3000/l/OVIEDO')).headers.get('location')).toBeNull();
  });
});
