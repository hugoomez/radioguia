import { getAuth } from './auth';
import { apiError } from './http';

export interface GuideIdentity {
  userId: string;
  email: string;
  name: string;
}

/** Sesión del guía a partir de la cookie de Better Auth, o `null`. */
export async function getGuide(request: Request): Promise<GuideIdentity | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return null;
  return { userId: session.user.id, email: session.user.email, name: session.user.name };
}

/** Igual que `getGuide`, pero lanza `401 UNAUTHORIZED` si no hay sesión. */
export async function requireGuide(request: Request): Promise<GuideIdentity> {
  const guide = await getGuide(request);
  if (!guide) throw apiError('UNAUTHORIZED', 'Inicia sesión para continuar');
  return guide;
}
