import { defineConfig } from 'vitest/config';

// Vitest 4+ sustituye vitest.workspace.ts por test.projects (ver docs/DECISIONS.md).
// `pnpm test` usa turbo (cada paquete ejecuta su propio `vitest run`); este fichero
// sirve para lanzar todo de una vez desde la raíz: `pnpm exec vitest run`.
export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*', 'tools/*'],
  },
});
