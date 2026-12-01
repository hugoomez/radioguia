import { ApiError } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { canonicalRedirect, classifyAuthError } from './AuthForm';

const api = (status: number) => new ApiError('INTERNAL', 'x', status);

describe('entrar: el mensaje dice la causa real', () => {
  it('solo 400/401 al entrar son credenciales; 403 origen; 429 demasiados intentos; 5xx red', () => {
    expect(classifyAuthError(api(401), 'signin')).toBe('error_credentials');
    expect(classifyAuthError(api(403), 'signin')).toBe('error_origin');
    expect(classifyAuthError(api(429), 'signin')).toBe('error_rate');
    expect(classifyAuthError(api(503), 'signin')).toBe('error_network');
    expect(classifyAuthError(new Error('x'), 'signin')).toBe('error_network');
    expect(classifyAuthError(api(422), 'signup')).toBe('error_other');
  });
});

describe('dirección oficial', () => {
  const canon = 'https://radioguia-one.vercel.app';
  it('desde otra dirección de Vercel redirige a la oficial con la misma ruta', () => {
    expect(canonicalRedirect('https://radioguia-hugoomezs-projects.vercel.app/entrar?next=/app', canon)).toBe(
      'https://radioguia-one.vercel.app/entrar?next=/app',
    );
  });
  it('no redirige en la oficial, en local ni sin dirección configurada (previews)', () => {
    expect(canonicalRedirect('https://radioguia-one.vercel.app/entrar', canon)).toBeNull();
    expect(canonicalRedirect('http://localhost:3000/entrar', canon)).toBeNull();
    expect(canonicalRedirect('https://radioguia-git-x.vercel.app/entrar', undefined)).toBeNull();
  });
});
