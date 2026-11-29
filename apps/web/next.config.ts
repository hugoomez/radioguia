import type { NextConfig } from 'next';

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
};

export default nextConfig;
