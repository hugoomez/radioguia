// C04 · Entrada del oyente en modo simulado: elegir francés cambia los textos y "Commencer l’écoute" lleva al
// reproductor sin errores de consola.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('listener-ios', 'listener-android');

test('elige francés, ve los textos en francés y pasa al reproductor', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/l/OVIEDO?mock=demo&mute=1&lang=en');
  await expect(page.getByTestId('join-title')).toHaveText('Visita a la Catedral de Oviedo');
  await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();

  await page.getByTestId('lang-option-fr').click();
  await expect(page.getByTestId('lang-option-fr')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Choisissez votre langue' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

  await page.getByTestId('start-listening').click();
  await expect(page).toHaveURL(/\/l\/OVIEDO\/escuchar/);
  await expect(page.getByTestId('listener-lang')).toHaveText('fr');
  await expect(page.getByTestId('listener-status')).not.toHaveText('ready', { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('un código que no existe muestra el campo para escribirlo y valida en vivo', async ({ page }) => {
  await page.goto('/l/ZZZZZZ?mock=not_found&lang=es');
  await expect(page.getByRole('heading', { name: 'No encontramos este tour' })).toBeVisible();
  const input = page.getByLabel('Código del tour');
  await input.fill('ovi');
  await input.blur();
  await expect(page.getByText('El código tiene 6 letras o números')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeDisabled();
  await input.fill('oviedo');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
});
