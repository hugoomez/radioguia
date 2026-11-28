// Capturas para la revisión visual (proyecto `shots`, `pnpm shots`). Se guardan en e2e/__screenshots__/
// (no versionado) y la CI las sube como artefacto.
import { test } from '@playwright/test';
import { DESIGN_KEY } from '../harness/console';

const VIEWPORTS = [
  { name: 'iphone15', width: 390, height: 844 },
  { name: 'pixel7', width: 412, height: 915 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'projector', width: 1920, height: 1080 },
];
const PAGES = [
  ['design', `/design?k=${DESIGN_KEY}`],
  ['landing', '/'],
  ['oyente', '/l/OVIEDO?mock=live&mute=1'],
  ['proyector', '/p/x?mock=live'],
  ['consola', '/app/directo/x?mock=live'],
] as const;

for (const vp of VIEWPORTS) {
  for (const scheme of ['dark', 'light'] as const) {
    test(`${vp.name} ${scheme}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme });
      const page = await ctx.newPage();
      for (const [name, url] of PAGES) {
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(600);
        await page.screenshot({ path: `e2e/__screenshots__/${name}-${vp.name}-${scheme}.png`, fullPage: true });
      }
      await ctx.close();
    });
  }
}
