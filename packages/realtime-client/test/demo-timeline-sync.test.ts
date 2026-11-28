import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_TIMELINE } from '../src/mock/demo-timeline';

describe('src/mock/demo-timeline.ts', () => {
  it('es copia exacta de fixtures/captions/demo-catedral.json (si falla: pnpm --filter @radioguia/realtime-client gen:timeline)', () => {
    const fixture = JSON.parse(
      readFileSync(new URL('../../../fixtures/captions/demo-catedral.json', import.meta.url), 'utf8'),
    );
    expect(DEMO_TIMELINE).toEqual(fixture);
  });
});
