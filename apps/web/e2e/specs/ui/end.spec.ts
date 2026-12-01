// C06 · Cierre del oyente en modo simulado: 5 estrellas, comentario y envío.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('listener-ios', 'listener-android');

test('envía una valoración de 5 estrellas', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/l/OVIEDO/escuchar?mock=ended&mute=1&lang=es');
  await expect(page.getByTestId('end-screen')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gracias por venir' })).toBeVisible();
  await expect(page.getByTestId('feedback-submit')).toBeDisabled();
  await page.getByTestId('rating-5').click();
  await expect(page.getByTestId('rating-5')).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Un comentario para el guía (opcional)').fill('¡Muy buena visita!');
  await page.getByTestId('feedback-submit').click();
  await expect(page.getByText('¡Gracias!')).toBeVisible();
  await expect(page.getByRole('link', { name: /Dejar propina/ })).toHaveAttribute('target', '_blank');
  expect(errors).toEqual([]);
});
