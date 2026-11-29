// Playwright (dueño: A). Proyectos de BRIEFING §12.4 + `shots` (capturas para revisión visual, artefacto de CI).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

// specs/integration/ (humo contra producción) solo con E2E_STAGING=1 (`pnpm e2e:staging`).
const staging = process.env.E2E_STAGING === '1';
const ignore = staging ? [/shots\.spec\.ts/] : [/shots\.spec\.ts/, /(^|[\\/])integration[\\/]/];

const PORT = Number(process.env.E2E_PORT ?? 3000);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const audio = (name: string) => fileURLToPath(new URL(`../../fixtures/audio/${name}`, import.meta.url));
// La grabación real la ponen los humanos; mientras, la señal sintética (sirve para transporte, no para STT).
const guideAudio = existsSync(audio('catedral-es-60s.wav'))
  ? audio('catedral-es-60s.wav')
  : audio('synthetic-voice-60s.wav');

export default defineConfig({
  testDir: './e2e/specs',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'guide',
      testIgnore: ignore,
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${guideAudio}`,
          ],
        },
      },
    },
    { name: 'listener-ios', testIgnore: ignore, use: { ...devices['iPhone 15'] } },
    { name: 'listener-android', testIgnore: ignore, use: { ...devices['Pixel 7'] } },
    {
      name: 'projector',
      testIgnore: ignore,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    { name: 'shots', testMatch: /shots\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm exec next start -p ${PORT}`,
        url: `${baseURL}/api/v1/health`,
        reuseExistingServer: true,
        timeout: 120_000,
        env: { DESIGN_KEY: process.env.DESIGN_KEY ?? 'e2e' },
      },
});
