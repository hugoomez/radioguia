import { defineConfig } from 'vitest/config';

// Plan B §B03/§B07: cobertura de líneas ≥ 95 % de los módulos de lógica pura. Se comprueba en cada `pnpm test`.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/segmenter.ts',
        'src/lag-controller.ts',
        'src/condense.ts',
        'src/silence.ts',
        'src/stats.ts',
        'src/cost.ts',
        'src/ring-buffer.ts',
      ],
      reporter: ['text'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
