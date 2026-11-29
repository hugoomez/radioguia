// Better Auth (plan A02): email + contraseña, adaptador Drizzle sobre @radioguia/db, plugin nextCookies.
// Se crea al primer uso (no al importar) para que `next build` no necesite secretos ni base de datos.
import { guideProfile, schema } from '@radioguia/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { getDb } from './db';
import { env } from './env';

function createAuth() {
  const db = getDb();
  return betterAuth({
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    basePath: '/api/auth',
    trustedOrigins: [env.betterAuthUrl, env.appUrl],
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: env.requireEmailVerification,
      minPasswordLength: 8,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 días: el guía no debería tener que volver a entrar durante la semana
      cookieCache: { enabled: true, maxAge: 60 * 5 },
    },
    databaseHooks: {
      user: {
        create: {
          // Perfil del guía al registrarse (plan `guia`). `/me` también lo crea si faltara.
          after: async (user) => {
            await db
              .insert(guideProfile)
              .values({ userId: user.id, displayName: (user.name || 'Guía').slice(0, 60) })
              .onConflictDoNothing();
          },
        },
      },
    },
    // Límite propio de Better Auth (por IP). AUTH_RATE_LIMIT=off solo en la web del job e2e de la CI, donde todos
    // los tests registran guías desde la misma IP.
    rateLimit: {
      enabled: env.authRateLimit,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
      },
    },
    telemetry: { enabled: false },
    // nextCookies debe ser el último plugin.
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
const g = globalThis as unknown as { __rgAuth?: { key: string; auth: Auth } };

export function getAuth(): Auth {
  const key = `${env.databaseUrl}|${env.betterAuthUrl}`;
  if (g.__rgAuth?.key !== key) g.__rgAuth = { key, auth: createAuth() };
  return g.__rgAuth.auth;
}
