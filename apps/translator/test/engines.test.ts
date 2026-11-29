import type { TargetLang } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { loadScript, MockSttEngine } from '../src/engines/mock/stt';
import { MockTtsEngine, mockTtsDurationMs } from '../src/engines/mock/tts';
import type { SttTokens } from '../src/engines/types';

const base = { sampleRate: 16000 as const, glossary: [], context: { title: 't', description: '', city: 'Oviedo' } };
const chunk = new Int16Array(640); // 40 ms a 16 kHz

async function run(targetLang: TargetLang | null, ms: number) {
  const stream = await new MockSttEngine().open({ ...base, targetLang });
  const got: SttTokens[] = [];
  stream.on('tokens', (t) => got.push(t));
  for (let t = 0; t < ms; t += 40) stream.write(chunk);
  return { stream, got };
}

const join = (toks: { text: string }[]) => toks.map((t) => t.text).join('');

describe('MockStt', () => {
  it('emite el guion al ritmo del audio, con endpoint al final de cada frase', async () => {
    const script = loadScript();
    const first = script.segments[0];
    if (!first) throw new Error('guion vacío');
    const { got } = await run('en', first.endMs + 400);
    const original = join(got.flatMap((t) => t.original));
    const translation = join(got.flatMap((t) => t.translation));
    expect(original).toBe(first.es);
    expect(translation).toBe(first.en);
    expect(got.filter((t) => t.endpoint)).toHaveLength(1);
    const toks = got.flatMap((t) => t.original);
    expect(toks[0]?.startMs).toBe(first.startMs);
    expect(toks.at(-1)?.endMs).toBe(first.endMs);
  });

  it('es determinista y no avanza en pausa', async () => {
    const a = await run(null, 20_000);
    const b = await run(null, 20_000);
    expect(JSON.stringify(a.got)).toBe(JSON.stringify(b.got));
    expect(a.got.every((t) => t.translation.length === 0)).toBe(true);
    const stream = await new MockSttEngine().open({ ...base, targetLang: 'fr' });
    const got: SttTokens[] = [];
    stream.on('tokens', (t) => got.push(t));
    stream.pause();
    for (let t = 0; t < 10_000; t += 40) stream.write(chunk);
    expect(got).toHaveLength(0);
  });

  it('vuelve a empezar el guion en bucle e inventa it/pt a partir del inglés', async () => {
    const script = loadScript();
    const { got } = await run('it', script.durationMs + (script.segments[0]?.endMs ?? 0) + 400);
    const endpoints = got.filter((t) => t.endpoint).length;
    expect(endpoints).toBe(script.segments.length + 1);
    expect(join(got.flatMap((t) => t.translation))).toContain('[it] Welcome');
  });
});

describe('MockTts', () => {
  it('dura chars / 15 s / speed, tras el TTFB', async () => {
    const tts = new MockTtsEngine({ ttfbMs: 20 });
    const text = 'Welcome to the Cathedral of San Salvador in Oviedo.';
    const t0 = Date.now();
    let first = 0;
    let samples = 0;
    for await (const c of tts.synthesize(text, { lang: 'en', voice: 'v', speed: 1 })) {
      first ||= Date.now() - t0;
      samples += c.length;
    }
    expect(first).toBeGreaterThanOrEqual(15);
    expect(Math.round((samples * 1000) / tts.sampleRate)).toBe(mockTtsDurationMs(text, 1));
    expect(mockTtsDurationMs(text, 1)).toBe(Math.round((text.length / 15) * 1000));
    expect(mockTtsDurationMs(text, 1.25)).toBeLessThan(mockTtsDurationMs(text, 1));
  });

  it('se puede abortar', async () => {
    const tts = new MockTtsEngine({ ttfbMs: 1000 });
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 10);
    const chunks: Int16Array[] = [];
    for await (const c of tts.synthesize('hola '.repeat(50), { lang: 'de', voice: 'v', speed: 1, signal: ctrl.signal }))
      chunks.push(c);
    expect(chunks.length).toBeLessThanOrEqual(1);
  });
});
