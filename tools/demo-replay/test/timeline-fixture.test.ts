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

  it('cada idioma tiene 9–11 finales con seq creciente y cada final de destino lleva audio', () => {
    for (const lang of timeline.langs) {
      const finals = timeline.entries
        .map((e) => e.message)
        .filter((m) => m.type === 'caption' && m.lang === lang && m.kind === 'final');
      expect(finals.length).toBeGreaterThanOrEqual(9);
      expect(finals.length).toBeLessThanOrEqual(11);
      finals.forEach((m, i) => {
        if (m.type !== 'caption') throw new Error('tipo');
        expect(m.seq).toBe(i);
        if (lang !== 'es') expect(m.audio?.durationMs).toBeGreaterThan(0);
      });
    }
  });

  it('las entradas están ordenadas y el estado se emite cada segundo', () => {
    const times = timeline.entries.map((e) => e.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const status = timeline.entries.filter((e) => e.message.type === 'status');
    expect(status.length).toBe(timeline.durationMs / 1000 + 1);
  });
});
