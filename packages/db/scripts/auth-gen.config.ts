// Configuración mínima de Better Auth solo para generar src/auth-schema.ts (pnpm --filter @radioguia/db auth:generate).
// La configuración real vive en apps/web/src/server/auth.ts; si se le añaden plugins con tablas, añadirlos aquí también.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';

export const auth = betterAuth({
  database: drizzleAdapter({}, { provider: 'pg' }),
  emailAndPassword: { enabled: true },
});
