import type { TargetLang } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { MockTtsEngine } from '../src/engines/mock/tts';
import type { TtsEngine } from '../src/engines/types';
import { LAZY_TTS_IDLE_MS, LazyTts } from '../src/session/lazy-tts';
import { prewarmTts } from '../src/session/prewarm';

const langs: TargetLang[] = ['en', 'fr', 'de'];

function clock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('LazyTts', () => {
  it('demo (lazyTts=false): voz en todos los idiomas desde el principio, sin cambios por oyentes', () => {
    const z = new LazyTts({ langs, lazy: false, captionsOnly: false });
    expect(z.start().map((c) => [c.lang, c.active, c.reason])).toEqual([
      ['en', true, 'start'],
      ['fr', true, 'start'],
      ['de', true, 'start'],
    ]);
    expect(z.update({})).toEqual([]);
    expect(z.tick()).toEqual([]);
    expect(langs.every((l) => z.isActive(l))).toBe(true);
  });

  it('captionsOnly: nunca hay voz, haya o no oyentes', () => {
    for (const lazy of [true, false]) {
      const z = new LazyTts({ langs, lazy, captionsOnly: true });
      expect(z.start()).toEqual([]);
      expect(z.update({ en: 5, fr: 1 })).toEqual([]);
      expect(langs.some((l) => z.isActive(l))).toBe(false);
    }
  });

  it('perezoso: se abre con el primer oyente; se cierra tras 2 min sin oyentes; vuelve si regresan', () => {
    const c = clock();
    const z = new LazyTts({ langs, lazy: true, captionsOnly: false, now: c.now });
    expect(z.start()).toEqual([]);
    expect(z.update({ es: 3, fr: 1 })).toEqual([{ lang: 'fr', active: true, reason: 'listener' }]);
    expect(z.update({ fr: 2 })).toEqual([]); // ya estaba
    // El oyente francés se va: sigue la voz hasta los 2 min.
    expect(z.update({ fr: 0 })).toEqual([]);
    c.advance(LAZY_TTS_IDLE_MS - 1);
    expect(z.tick()).toEqual([]);
    expect(z.isActive('fr')).toBe(true);
    c.advance(1);
    expect(z.tick()).toEqual([{ lang: 'fr', active: false, reason: 'idle' }]);
    expect(z.tick()).toEqual([]);
    expect(z.update({ fr: 1, de: 1 }).map((x) => x.lang)).toEqual(['fr', 'de']);
  });

  it('si vuelve un oyente antes de los 2 min, no se cierra', () => {
    const c = clock();
    const z = new LazyTts({ langs: ['en'], lazy: true, captionsOnly: false, now: c.now, idleMs: 1000 });
    z.update({ en: 1 });
    z.update({ en: 0 });
    c.advance(900);
    z.update({ en: 1 });
    c.advance(5000);
    expect(z.tick()).toEqual([]);
    expect(z.isActive('en')).toBe(true);
  });
});

describe('prewarmTts', () => {
  it('abre la conexión y sintetiza una frase descartada por idioma', async () => {
    const warmed: string[] = [];
    const said: string[] = [];
    const mock = new MockTtsEngine({ ttfbMs: 5 });
    const tts: TtsEngine = {
      name: 'spy',
      sampleRate: mock.sampleRate,
      warm: async (l) => {
        warmed.push(l);
      },
      synthesize: (text, o) => {
        said.push(`${o.lang}:${text}:${o.voice}`);
        return mock.synthesize(text, o);
      },
    };
    const r = await prewarmTts(tts, langs, (l) => `voz-${l}`);
    expect(r.map((x) => [x.lang, x.ok])).toEqual([
      ['en', true],
      ['fr', true],
      ['de', true],
    ]);
    expect(warmed).toEqual(langs);
    expect(said).toEqual(['en:Ok.:voz-en', 'fr:Ok.:voz-fr', 'de:Ok.:voz-de']);
  });

  it('un idioma que falla o tarda no bloquea a los demás', async () => {
    const mock = new MockTtsEngine({ ttfbMs: 5 });
    const tts: TtsEngine = {
      name: 'flaky',
      sampleRate: mock.sampleRate,
      warm: async (l) => {
        if (l === 'fr') throw new Error('sin conexión');
      },
      synthesize: (text, o) => (o.lang === 'de' ? new MockTtsEngine({ ttfbMs: 5000 }) : mock).synthesize(text, o),
    };
    const r = await prewarmTts(tts, langs, () => 'v', { timeoutMs: 100 });
    expect(r).toEqual([
      expect.objectContaining({ lang: 'en', ok: true }),
      expect.objectContaining({ lang: 'fr', ok: false, error: 'sin conexión' }),
      expect.objectContaining({ lang: 'de', ok: false, error: 'timeout' }),
    ]);
  });
});
