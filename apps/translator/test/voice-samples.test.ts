import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICES, DEMO_TEXT, wav } from '../scripts/voice-samples';

describe('voice-samples (B14)', () => {
  it('WAV PCM s16le mono con cabecera correcta', () => {
    const b = wav(new Int16Array([1, -1, 300]), 24000);
    expect(b.length).toBe(44 + 6);
    expect(b.toString('ascii', 0, 4)).toBe('RIFF');
    expect(b.readUInt32LE(24)).toBe(24000);
    expect(b.readUInt16LE(22)).toBe(1);
    expect(b.readInt16LE(44 + 4)).toBe(300);
  });

  it('texto de la demo en los tres idiomas y varias voces candidatas', () => {
    expect(Object.keys(DEMO_TEXT).sort()).toEqual(['de', 'en', 'fr']);
    for (const t of Object.values(DEMO_TEXT)) expect(t).toMatch(/Oviedo/);
    expect(DEFAULT_VOICES.length).toBeGreaterThanOrEqual(4);
  });
});
