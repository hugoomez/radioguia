import type { NextConfig } from 'next';
import { securityHeaders } from './src/server/csp';

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // El replay de la demo (A11) lee fixtures/demo-replay/ en tiempo de ejecución: que vaya en el despliegue.
  outputFileTracingIncludes: {
    '/api/v1/replay/[file]': ['../../fixtures/demo-replay/**/*'],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // Cabeceras de seguridad (A18): CSP, Permissions-Policy (micrófono y wake lock), Referrer-Policy, nosniff.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({
          livekitUrl: process.env.NEXT_PUBLIC_LIVEKIT_URL ?? process.env.LIVEKIT_URL,
          dev: process.env.NODE_ENV !== 'production',
        }),
      },
    ];
  },
};

export default nextConfig;
