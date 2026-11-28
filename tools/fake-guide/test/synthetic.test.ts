import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeWav, readWav, syntheticVoice } from '../src/index';

describe('señal sintética y WAV', () => {
  it('es determinista, tiene ráfagas y silencios y sobrevive a escribir/leer WAV', () => {
    const a = syntheticVoice(3);
    expect(a).toEqual(syntheticVoice(3));
    expect(a.length).toBe(48000);
    const rms = (from: number) => Math.sqrt(a.slice(from, from + 160).reduce((s, x) => s + x * x, 0) / 160);
    const levels = Array.from({ length: 300 }, (_, i) => rms(i * 160));
    expect(Math.max(...levels)).toBeGreaterThan(1500);
    expect(Math.min(...levels)).toBeLessThan(200);
    const dir = mkdtempSync(join(tmpdir(), 'rg-'));
    const file = join(dir, 'x.wav');
    writeFileSync(file, encodeWav(a, 16000));
    const back = readWav(file);
    expect(back.sampleRate).toBe(16000);
    expect(back.samples).toEqual(a);
  });
});
