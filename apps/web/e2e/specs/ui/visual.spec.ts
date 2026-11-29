// Banco de capturas de la revisión visual (plan C §3.0, C01). Recorre ROUTES × tamaños × temas × estados y guarda
// capturas de página completa en e2e/__screenshots__/ui/ (no versionado; la CI las sube como artefacto del job e2e).
// Falla si alguna página emite errores de consola. En CI solo los estados `core`; con `pnpm shots` o SHOTS_FULL=1, todos.
import { expect, test } from '@playwright/test';
import { collectErrors, DESIGN_KEY } from '../../harness/console';
import { ROUTES, shotUrl, THEMES, VIEWPORTS, type ViewportName } from './routes';

const FULL = process.env.SHOTS_FULL === '1' || process.env.npm_lifecycle_event === 'shots';

// Un solo proyecto basta: cada test crea su propio contexto con el tamaño y el tema.
test.beforeEach(({ browserName }, info) => {
  test.skip(info.project.name !== 'projector' || browserName !== 'chromium', 'Solo en el proyecto projector');
});
test.describe.configure({ mode: 'parallel' });

for (const route of ROUTES) {
  const viewports = route.viewports ?? (Object.keys(VIEWPORTS) as ViewportName[]);
  for (const vp of viewports) {
    test(`${route.name} · ${vp}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const problems: string[] = [];
      for (const theme of THEMES) {
        const ctx = await browser.newContext({
          viewport: VIEWPORTS[vp],
          colorScheme: theme,
          isMobile: vp === 'iphone15' || vp === 'pixel7',
          hasTouch: vp === 'iphone15' || vp === 'pixel7',
          deviceScaleFactor: 1,
        });
        const page = await ctx.newPage();
        const errors = collectErrors(page);
        for (const state of route.states.filter((s) => FULL || s.core)) {
          await page.goto(shotUrl(route, state, theme, DESIGN_KEY), { waitUntil: 'networkidle' });
          await page.waitForTimeout(900);
          const file = `${route.name}${state.mock ? `-${state.mock}` : ''}-${vp}-${theme}.png`;
          await page.screenshot({ path: `e2e/__screenshots__/ui/${file}`, fullPage: true });
          // 404 provoca un error de red esperado en la consola; el resto no debe tener ninguno.
          const real = errors.filter((e) => !(route.name === '404' && /404/.test(e)));
          if (real.length) problems.push(`${file}: ${real.join(' | ')}`);
          errors.length = 0;
        }
        await ctx.close();
      }
      expect(problems).toEqual([]);
    });
  }
}
