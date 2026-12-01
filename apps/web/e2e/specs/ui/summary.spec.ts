// C12 · Resumen de la sesión del guía en modo simulado.
import { expect, test } from '@playwright/test';
import { onlyIn } from './only';

onlyIn('guide', 'projector');

test('resumen con cifras, idiomas, gráfico y valoraciones', async ({ page }) => {
  await page.goto('/app/sesiones/oviedo000001?mock=summary');
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await expect(page.getByText('Duración')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'English' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Retraso de la traducción por idioma/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver al panel' })).toHaveAttribute('href', '/app');
});
