import { test } from '@playwright/test';

/**
 * Ejecuta los tests del fichero solo en los proyectos de Playwright que tienen sentido para esa pantalla (el proyector
 * en 1920×1080, el oyente en los móviles, el guía en su proyecto). Sin esto cada test corría en los cuatro proyectos:
 * cuatro veces más trabajo para la CI y fallos por carga (p. ej. el proyector en `listener-android`).
 */
export function onlyIn(...projects: ('guide' | 'listener-ios' | 'listener-android' | 'projector')[]): void {
  // biome-ignore lint/correctness/noEmptyPattern: Playwright exige desestructurar el primer argumento (sin fixtures).
  test.beforeEach(({}, info) => {
    test.skip(!projects.includes(info.project.name as (typeof projects)[number]), `Solo en ${projects.join(', ')}`);
  });
}
