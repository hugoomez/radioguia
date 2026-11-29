// MockTts (plan B §B02.6): un tono "silábico" de duración chars / 15 s / speed, tras un TTFB configurable.
// Devuelve el audio más rápido que el tiempo real, como un TTS de verdad.
import type { TargetLang } from '@radioguia/contracts';
import type { TtsEngine, TtsOptions } from '../types';

export const MOCK_TTS_SAMPLE_RATE = 48000;
const CHARS_PER_SEC = 15;
const CHUNK_MS = 100;
const FREQ: Record<TargetLang, number> = { en: 220, fr: 247, de: 262, it: 294, pt: 330 };

export function mockTtsDurationMs(text: string, speed: number): number {
  return Math.round((text.length / CHARS_PER_SEC / speed) * 1000);
}

export interface MockTtsOptions {
  ttfbMs?: number;
  sampleRate?: number;
}

export class MockTtsEngine implements TtsEngine {
  readonly name = 'mock';
  readonly sampleRate: number;
  private readonly ttfbMs: number;

  constructor(opts: MockTtsOptions = {}) {
    this.ttfbMs = opts.ttfbMs ?? 150;
    this.sampleRate = opts.sampleRate ?? MOCK_TTS_SAMPLE_RATE;
  }

  async warm(_lang: TargetLang): Promise<void> {}

  async *synthesize(text: string, opts: TtsOptions): AsyncIterable<Int16Array> {
    const total = Math.round((mockTtsDurationMs(text, opts.speed) * this.sampleRate) / 1000);
    if (total === 0) return;
    if (this.ttfbMs > 0) await abortableDelay(this.ttfbMs, opts.signal);
    const freq = FREQ[opts.lang];
    const chunk = Math.round((this.sampleRate * CHUNK_MS) / 1000);
    const ramp = Math.round(this.sampleRate * 0.05);
    for (let pos = 0; pos < total; pos += chunk) {
      if (opts.signal?.aborted) return;
      const n = Math.min(chunk, total - pos);
      const out = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const s = pos + i;
        const env = Math.min(1, s / ramp, (total - s) / ramp);
        const syllable = 0.55 + 0.45 * Math.sin((2 * Math.PI * s) / (this.sampleRate * 0.18));
        out[i] = Math.round(3000 * env * syllable * Math.sin((2 * Math.PI * freq * s) / this.sampleRate));
      }
      yield out;
    }
  }
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}
