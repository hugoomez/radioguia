// Contraste WCAG 2.2 de los pares texto/fondo de BRIEFING §9.2 (C01). Lee los valores reales de tokens.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function themeTokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const open = css.indexOf('{', start);
  const body = css.slice(open + 1, css.indexOf('}', open));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
}

const THEMES = {
  dark: themeTokens('[data-theme="dark"]'),
  light: themeTokens('[data-theme="light"] {'),
};
const BACKGROUNDS = ['--bg', '--surface', '--surface-2'];
const TEXT = ['--text', '--text-muted', '--ok', '--warn', '--bad', '--stone'];
const LANGS = ['--lang-es', '--lang-en', '--lang-fr', '--lang-de', '--lang-it', '--lang-pt'];

describe('contrastRatio', () => {
  it('blanco sobre negro es 21:1 y un color consigo mismo 1:1', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#ff6b3d', '#ff6b3d')).toBeCloseTo(1, 5);
  });
});

for (const [name, t] of Object.entries(THEMES)) {
  describe(`tema ${name}`, () => {
    const pairs: [string, string, number][] = [
      ...TEXT.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg, 4.5] as [string, string, number])),
      ['--signal', '--bg', 4.5],
      ['--signal', '--surface', 4.5],
      ['--on-signal', '--signal', 4.5],
      ...LANGS.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg, 3] as [string, string, number])),
      ['--signal', '--surface-2', 3],
    ];
    it.each(pairs)('%s sobre %s ≥ %s:1', (fg, bg, min) => {
      const a = t[fg];
      const b = t[bg];
      expect(a, fg).toBeDefined();
      expect(b, bg).toBeDefined();
      expect(contrastRatio(a as string, b as string)).toBeGreaterThanOrEqual(min);
    });
  });
}
