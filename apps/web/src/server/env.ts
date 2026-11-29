// Variables de entorno del servidor (BRIEFING §13.2). Se leen al usarlas, no al importar, para que `next build`
// no necesite secretos. Fuera de producción hay valores de desarrollo (no secretos) para trabajar sin .env.local.
const isProd = () => process.env.NODE_ENV === 'production';

function required(name: string, devDefault: string): string {
  const v = process.env[name];
  if (v) return v;
  if (isProd()) throw new Error(`Falta la variable de entorno ${name}`);
  return devDefault;
}

export const env = {
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL ?? process.env.BETTER_AUTH_URL ?? 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
  },
  get databaseUrl() {
    return required('DATABASE_URL', 'postgres://radioguia:radioguia@localhost:5432/radioguia');
  },
  get betterAuthSecret() {
    return required('BETTER_AUTH_SECRET', 'dev-better-auth-secret-not-real-0123456789');
  },
  get betterAuthUrl() {
    return (process.env.BETTER_AUTH_URL ?? this.appUrl).replace(/\/$/, '');
  },
  get requireEmailVerification() {
    return process.env.REQUIRE_EMAIL_VERIFICATION === 'true';
  },
  get livekitUrl() {
    return required('LIVEKIT_URL', 'ws://localhost:7880');
  },
  /** URL que reciben los navegadores (puede diferir de la interna). */
  get livekitPublicUrl() {
    return process.env.NEXT_PUBLIC_LIVEKIT_URL ?? this.livekitUrl;
  },
  get livekitApiKey() {
    return required('LIVEKIT_API_KEY', 'devkey');
  },
  get livekitApiSecret() {
    return required('LIVEKIT_API_SECRET', 'secret');
  },
  get workerUrl() {
    return required('WORKER_URL', 'http://localhost:8787').replace(/\/$/, '');
  },
  get workerSharedSecret() {
    return required('WORKER_SHARED_SECRET', 'dev-worker-secret-not-real');
  },
  get internalCallbackSecret() {
    return required('INTERNAL_CALLBACK_SECRET', 'dev-callback-secret-not-real');
  },
  /** Límite de peticiones de Better Auth: activo en producción salvo AUTH_RATE_LIMIT=off. */
  get authRateLimit() {
    return isProd() && process.env.AUTH_RATE_LIMIT !== 'off';
  },
  get isProd() {
    return isProd();
  },
};
