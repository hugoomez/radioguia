import { defineConfig } from 'vitest/config';

// Plan B §B03: cobertura de líneas ≥ 95 % de cada módulo de lógica pura. Se comprueba en cada `pnpm test`.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/segmenter.ts'],
      reporter: ['text-summary'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
