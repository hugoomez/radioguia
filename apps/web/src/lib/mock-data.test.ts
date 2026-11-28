import { readFileSync } from 'node:fs';
import { GlossaryTermInputSchema } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { OVIEDO_GLOSSARY } from './mock-data';

describe('glosario de Oviedo', () => {
  it('coincide con fixtures/glossary/oviedo.json (BRIEFING §8.3)', () => {
    const fixture = JSON.parse(
      readFileSync(new URL('../../../../fixtures/glossary/oviedo.json', import.meta.url), 'utf8'),
    );
    expect(OVIEDO_GLOSSARY).toEqual(fixture.terms);
    for (const t of fixture.terms) GlossaryTermInputSchema.parse(t);
    expect(fixture.terms).toHaveLength(23);
  });
});
