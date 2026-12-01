// C09 · Panel y asistente del guía en modo simulado: clonar el tour de ejemplo y añadir un término al glosario.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('guide');

test('clona el tour de ejemplo y añade un término', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/app?mock=empty');
  await expect(page.getByRole('heading', { name: 'Crea tu primer tour en un minuto' })).toBeVisible();
  await page.getByTestId('tour-demo').click();
  await expect(page).toHaveURL(/\/app\/tours\/[^/]+$/, { timeout: 15_000 });

  await page.getByRole('button', { name: 'Paso 3: Glosario' }).click();
  const rows = page.getByTestId('glossary-row');
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  await page.getByTestId('glossary-add').click();
  await expect(rows).toHaveCount(before + 1);
  await page.getByLabel('Término en español').last().fill('Torre de la catedral');
  await expect(page.getByText('Guardado').first()).toBeVisible({ timeout: 5000 });
  expect(errors).toEqual([]);
});
