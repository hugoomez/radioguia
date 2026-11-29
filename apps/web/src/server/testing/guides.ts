import { POST as authPost } from '@/app/api/auth/[...all]/route';
import { cookieFrom, req } from './test-db';

let n = 0;
export const TEST_PASSWORD = 'contraseña-larga';

/** Registra un guía nuevo por la API de Better Auth y devuelve su cookie de sesión. */
export async function signUpGuide(name = 'Guía de prueba') {
  n += 1;
  const email = `guia${Date.now()}${n}@radioguia.test`;
  const res = await authPost(
    req('/api/auth/sign-up/email', { method: 'POST', body: { email, password: TEST_PASSWORD, name } }),
  );
  if (res.status !== 200) throw new Error(`sign-up ${res.status}: ${await res.text()}`);
  const cookie = cookieFrom(res);
  if (!cookie) throw new Error('sign-up sin cookie');
  const body = (await res.json()) as { user: { id: string } };
  return { email, cookie, password: TEST_PASSWORD, userId: body.user.id };
}
