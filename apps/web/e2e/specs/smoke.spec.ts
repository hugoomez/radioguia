// E2E de humo de la fase común (00-COMMON K09). Los amplían A y C.
import { expect, test } from '@playwright/test';
import { collectErrors, DESIGN_KEY } from '../harness/console';

test('landing, /design, oyente y proyector cargan sin errores de consola', async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto(`/design?k=${DESIGN_KEY}`);
  await expect(page.getByRole('heading', { name: 'Señal sobre piedra' })).toBeVisible();

  await page.goto('/l/OVIEDO?mock=demo&mute=1&speed=4&lang=es');
  await expect(page.getByTestId('listener-status')).toHaveText('ready');
  await page.getByRole('button', { name: 'Empezar a escuchar' }).click();
  await expect(page.getByTestId('listener-status')).toHaveText('live', { timeout: 15_000 });
  await expect(page.getByTestId('current-caption')).not.toHaveText('—', { timeout: 15_000 });

  await page.goto('/p/x?mock=live&speed=4');
  await expect(page.getByTestId('projector-status')).toHaveText('live');
  for (const lang of ['es', 'en', 'fr', 'de']) await expect(page.getByTestId(`lane-${lang}`)).toBeVisible();

  expect(errors).toEqual([]);
});
