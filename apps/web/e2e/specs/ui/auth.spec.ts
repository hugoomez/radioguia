// C08 · Registro e inicio de sesión del guía en modo simulado (NEXT_PUBLIC_MOCK_API=1).
import { expect, test } from '@playwright/test';
import { onlyIn } from './only';

onlyIn('guide');

test('registro con validación en línea y paso al panel', async ({ page }) => {
  await page.goto('/registro');
  await page.getByLabel('Email').fill('no-es-un-email');
  await page.getByLabel('Email').blur();
  await expect(page.getByText('Escribe un email válido')).toBeVisible();

  await page.getByLabel('Tu nombre').fill('Lucía');
  await page.getByLabel('Email').fill('lucia@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('catedral2026');
  await page.getByTestId('auth-submit').click();
  await expect(page).toHaveURL(/\/app$/);
});

test('entrar respeta ?next= interno', async ({ page }) => {
  await page.goto('/entrar?next=/app/tours/nuevo');
  await page.getByLabel('Email').fill('demo@radioguia.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('catedral2026');
  await page.getByTestId('auth-submit').click();
  await expect(page).toHaveURL(/\/app\/tours\/nuevo$/);
});
