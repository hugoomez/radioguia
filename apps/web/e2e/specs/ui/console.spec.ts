// C11 · Consola en directo del guía en modo simulado.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('guide');

test('en directo: micro, idiomas y terminar con confirmación', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/directo/oviedo000001?mock=live');
  await expect(page.getByRole('button', { name: 'Silenciar micrófono' })).toBeVisible();
  for (const lang of ['en', 'fr', 'de']) await expect(page.getByTestId(`guide-lang-row-${lang}`)).toBeVisible();
  // Todo en una pantalla, sin scroll.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);

  await page.getByRole('button', { name: 'Silenciar micrófono' }).click();
  await expect(page.getByTestId('guide-banner')).toContainText('Micro silenciado');

  await page.getByTestId('guide-end').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar tour' }).click();
  await expect(page).toHaveURL(/\/app\/sesiones\/oviedo000001/, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('worker caído: banner rojo de voz original', async ({ page }) => {
  await page.goto('/app/directo/oviedo000001?mock=worker_down');
  await expect(page.getByTestId('guide-banner')).toContainText(/voz original/i);
});
