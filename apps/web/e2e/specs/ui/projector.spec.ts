// C07 · Proyector en modo simulado: waiting → (Q) live → (C) coste → (S) resumen, y (R) grabación del ensayo.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('projector');

test('waiting → live → coste → resumen con las teclas', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/p/oviedo000001?mock=waiting&k=mock-projector-key');
  const shell = page.getByTestId('projector');
  await expect(shell).toHaveAttribute('data-view', 'waiting');
  await expect(page.getByTestId('projector-qr')).toContainText('OVIEDO');

  await page.keyboard.press('q');
  await expect(shell).toHaveAttribute('data-view', 'live');
  for (const lang of ['es', 'en', 'fr', 'de']) await expect(page.getByTestId(`projector-lane-${lang}`)).toBeVisible();
  await expect(page.getByTestId('projector-cost')).toBeVisible();

  await page.keyboard.press('c');
  await expect(page.getByRole('dialog', { name: 'Coste del tour' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Coste del tour' })).toHaveCount(0);

  await page.keyboard.press('s');
  await expect(page.getByTestId('projector-summary')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Visita terminada' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('R muestra la grabación del ensayo con su etiqueta', async ({ page }) => {
  await page.goto('/p/oviedo000001?mock=live&k=mock-projector-key');
  await expect(page.getByTestId('projector')).toHaveAttribute('data-view', 'live');
  await page.keyboard.press('r');
  await expect(page.getByTestId('replay-badge')).toHaveText('Grabación del ensayo');
  await page.keyboard.press('d');
  await expect(page.getByRole('complementary', { name: 'Depuración' })).toContainText('replay');
});
