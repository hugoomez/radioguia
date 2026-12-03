import { readFileSync } from 'node:fs';
import { TimelineSchema } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';

const timeline = TimelineSchema.parse(
  JSON.parse(readFileSync(new URL('../../../fixtures/captions/demo-catedral.json', import.meta.url), 'utf8')),
);

describe('fixtures/captions/demo-catedral.json', () => {
  it('valida y cubre es, en, fr y de', () => {
    expect(timeline.langs).toEqual(['es', 'en', 'fr', 'de']);
    expect(timeline.entries.at(-1)?.message).toMatchObject({ type: 'status', state: 'ended' });
  });

  // Grabada de una sesión real (B13): el número de frases depende de cómo corte el segmentador cada idioma.
  // Como mucho un final cada 2 s: más significaría frases rotas en trozos.
  it('cada idioma tiene ≥ 5 finales (≤ 1 cada 2 s) con seq creciente desde 0 y cada final de destino lleva audio', () => {
    for (const lang of timeline.langs) {
      const finals = timeline.entries
        .map((e) => e.message)
        .filter((m) => m.type === 'caption' && m.lang === lang && m.kind === 'final');
      expect(finals.length).toBeGreaterThanOrEqual(5);
      expect(finals.length).toBeLessThanOrEqual(Math.floor(timeline.durationMs / 2000));
      finals.forEach((m, i) => {
        if (m.type !== 'caption') throw new Error('tipo');
        expect(m.seq).toBe(i);
        if (lang !== 'es') expect(m.audio?.durationMs).toBeGreaterThan(0);
      });
    }
  });

  it('las entradas están ordenadas y el estado se emite más o menos cada segundo', () => {
    const times = timeline.entries.map((e) => e.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const status = timeline.entries.filter((e) => e.message.type === 'status');
    const expected = timeline.durationMs / 1000;
    expect(status.length).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
    expect(status.length).toBeLessThanOrEqual(Math.ceil(expected * 1.1) + 1);
  });
});
