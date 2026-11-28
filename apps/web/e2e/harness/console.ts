// Arnés común (dueño: A): recoge errores de consola y de página para fallar el test si aparece alguno.
import type { Page } from '@playwright/test';

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

export const DESIGN_KEY = process.env.DESIGN_KEY ?? 'e2e';
