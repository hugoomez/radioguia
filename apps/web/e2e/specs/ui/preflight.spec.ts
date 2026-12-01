// C10 · Preparar emisión en modo simulado: las comprobaciones pasan a verde y se habilita "Empezar a emitir".
import { expect, test } from '@playwright/test';
import { collectErrors } from '../../harness/console';
import { onlyIn } from './only';

onlyIn('guide');

test('las cinco comprobaciones pasan a verde y se puede emitir', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/app/tours/tourdemo0001/emitir');
  await expect(page.getByTestId('go-live')).toBeDisabled();
  for (const id of ['mic_permission', 'mic_level', 'livekit', 'worker', 'wake_lock'])
    await expect(page.getByTestId(`preflight-check-${id}`)).toHaveAttribute('data-state', 'ok', { timeout: 10_000 });
  await expect(page.getByText('OVIEDO', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('go-live')).toBeEnabled();
  await page.getByTestId('go-live').click();
  await expect(page).toHaveURL(/\/app\/directo\//);
  expect(errors).toEqual([]);
});

test('sin permiso de micrófono explica cómo darlo y no deja emitir', async ({ page }) => {
  await page.goto('/app/tours/tourdemo0001/emitir?mock=error');
  await expect(page.getByTestId('preflight-check-mic_permission')).toHaveAttribute('data-state', 'fail');
  await expect(page.getByText('El navegador no deja usar el micrófono')).toBeVisible();
  await expect(page.getByTestId('go-live')).toBeDisabled();
});
