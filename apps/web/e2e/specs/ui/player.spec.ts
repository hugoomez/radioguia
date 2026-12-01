// C05 · Reproductor del oyente con el mock `demo`: subtítulos que avanzan, cambio de idioma, modo bolsillo y A+.
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('listener-ios', 'listener-android');

test('subtítulos, cambio de idioma, modo bolsillo y tamaño de letra', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/l/OVIEDO?mock=demo&mute=1&speed=4&lang=en');
  await page.getByTestId('start-listening').click();
  await expect(page).toHaveURL(/\/escuchar/);
  await expect(page.getByTestId('caption-current')).toHaveText(/\w+/, { timeout: 20_000 });

  await page.getByTestId('lang-switch').click();
  // Next 16 conserva oculta la página de entrada (Activity): se busca dentro de la hoja.
  await page.getByRole('dialog').getByTestId('lang-option-fr').click();
  await expect(page.getByTestId('listener-lang')).toHaveText('fr');
  await expect(page.getByTestId('lang-switch')).toContainText('Français');

  await page.getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mode poche' }).click();
  await expect(page.getByTestId('pocket-mode')).toBeVisible();
  await page.getByTestId('pocket-mode').click();
  await expect(page.getByTestId('pocket-mode')).toHaveCount(0);

  const stack = page.getByTestId('caption-current').locator('xpath=..');
  const before = await stack.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  await page.getByRole('button', { name: 'Lecture' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Texte plus grand' }).click();
  await expect
    .poll(() => stack.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)))
    .toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('audio bloqueado: la capa pide un toque y desaparece', async ({ page }) => {
  await page.goto('/l/OVIEDO/escuchar?mock=audio_blocked&mute=1&lang=es');
  await expect(page.getByTestId('resume-overlay')).toContainText('Toca para activar el sonido');
  await page.getByTestId('resume-overlay').click();
  await expect(page.getByTestId('resume-overlay')).toHaveCount(0);
});
