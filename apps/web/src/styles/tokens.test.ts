import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const tokensCss = read('./tokens.css');
const globalsCss = read('../app/globals.css');
const designDoc = read('../../../../docs/design/DESIGN-SYSTEM.md');

/** Bloque de declaraciones del primer selector que contiene `selector`. */
function block(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`No encuentro ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}
const value = (body: string, name: string) =>
  body
    .match(new RegExp(String.raw`(?:^|[\s;])${name}:\s*([^;]+);`))?.[1]
    ?.trim()
    .toLowerCase();

// BRIEFING §9.2: [token, oscuro, claro]
const BRIEFING_COLORS: [string, string, string][] = [
  ['--bg', '#0a1420', '#f7f3ec'],
  ['--surface', '#111d2b', '#ffffff'],
  ['--surface-2', '#172636', '#efe9df'],
  ['--line', '#22344a', '#ddd4c6'],
  ['--text', '#eef2f6', '#0a1420'],
  ['--text-muted', '#93a4b6', '#52606e'],
  ['--signal', '#ff6b3d', '#c74116'], // claro ajustado a AA (C01, DESIGN-SYSTEM §2.1)
  ['--stone', '#d9c3a0', '#80612f'], // ídem
  ['--ok', '#5fd39a', '#107244'], // ídem
  ['--warn', '#f5b83d', '#8f5b00'], // ídem
  ['--bad', '#ff5468', '#c21b33'],
  ['--lang-es', '#ff8a65', '#c2471e'],
  ['--lang-en', '#6cb4ff', '#1d63b8'],
  ['--lang-fr', '#c59bff', '#6f3fc4'],
  ['--lang-de', '#ffd166', '#8c6500'],
  ['--lang-it', '#5be0b3', '#0f7c5a'],
  ['--lang-pt', '#f78fb3', '#a62d5c'],
];

describe('tokens de diseño', () => {
  const dark = block(tokensCss, '[data-theme="dark"]');
  const light = block(tokensCss, '[data-theme="light"] {');

  it.each(BRIEFING_COLORS)('%s coincide con BRIEFING §9.2 (con los ajustes AA de C01)', (token, d, l) => {
    expect(value(dark, token)).toBe(d);
    expect(value(light, token)).toBe(l);
  });

  it('radios y duraciones de §9.2', () => {
    const root = block(tokensCss, ':root {');
    expect(value(root, '--radius-sm')).toBe('8px');
    expect(value(root, '--radius')).toBe('14px');
    expect(value(root, '--radius-lg')).toBe('22px');
    expect(value(root, '--dur-fast')).toBe('120ms');
    expect(value(root, '--dur')).toBe('220ms');
    expect(value(root, '--dur-slow')).toBe('600ms');
  });

  it('cada token citado en DESIGN-SYSTEM.md existe en el CSS', () => {
    const cited = new Set(
      [...designDoc.matchAll(/`[^`\n]*`/g)]
        .flatMap((m) => [...m[0].matchAll(/--[a-z][a-z0-9-]*/g)].map((t) => t[0]))
        .filter((t) => !t.endsWith('-xx')),
    );
    expect(cited.size).toBeGreaterThan(20);
    const css = tokensCss + globalsCss;
    const missing = [...cited].filter((t) => !new RegExp(String.raw`${t}\s*:`).test(css));
    expect(missing).toEqual([]);
  });
});
