import { existsSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { GlossaryTerm } from '@radioguia/contracts';
import { createSegmenter, type Segment } from '@radioguia/pipeline';
import { afterEach, describe, expect, it } from 'vitest';
import { type WebSocket, WebSocketServer } from 'ws';
import { createEngines } from '../src/engines';
import { buildContext } from '../src/engines/soniox/context';
import { buildStartConfig, SonioxParser } from '../src/engines/soniox/protocol';
import { SonioxSttEngine, toPcmS16le } from '../src/engines/soniox/stt';
import type { EngineError, SttStreamConfig, SttTokens } from '../src/engines/types';

const FIX = (name: string) => fileURLToPath(new URL(`./fixtures/soniox/${name}`, import.meta.url));
const lines = (name: string) => readFileSync(FIX(name), 'utf8').split('\n').filter(Boolean);
const OVIEDO = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL('../../../fixtures/glossary/oviedo.json', import.meta.url)), 'utf8'),
  ) as { terms: Omit<GlossaryTerm, 'id'>[] }
).terms.map((t, i) => ({ ...t, id: `g${i}` }));
const tour = { title: 'Catedral y prerrománico', description: 'Paseo por el casco antiguo.', city: 'Oviedo' };

describe('buildContext (BRIEFING §8.3)', () => {
  it('con el glosario de Oviedo: terms para todos y translation_terms del idioma (vacío ⇒ igual)', () => {
    const en = buildContext(tour, OVIEDO, 'en');
    expect(en.general).toEqual([
      { key: 'domain', value: 'Visita guiada turística a pie' },
      { key: 'city', value: 'Oviedo, España' },
      { key: 'topic', value: 'Catedral y prerrománico' },
    ]);
    expect(en.text).toBe('Paseo por el casco antiguo.');
    expect(en.terms).toContain('Cámara Santa');
    expect(en.terms).toHaveLength(OVIEDO.length);
    expect(en.translation_terms).toContainEqual({ source: 'Cámara Santa', target: 'Holy Chamber' });
    expect(en.translation_terms).toContainEqual({ source: 'Santullano', target: 'Santullano' });
    expect(en.translation_terms).toContainEqual({ source: 'Camino de Santiago', target: 'Way of St James' });

    const de = buildContext(tour, OVIEDO, 'de');
    expect(de.translation_terms).toContainEqual({ source: 'Arca Santa', target: 'Arca Santa' });
    expect(de.translation_terms).toContainEqual({ source: 'Alfonso II el Casto', target: 'Alfons II. der Keusche' });
    const fr = buildContext(tour, OVIEDO, 'fr');
    expect(fr.translation_terms).toContainEqual({ source: 'Pelayo', target: 'Pélage' });
    // it/pt no tienen traducciones en el seed: todo source = target
    expect(buildContext(tour, OVIEDO, 'it').translation_terms?.every((t) => t.source === t.target)).toBe(true);
  });

  it('flujo es: sin translation_terms; sin descripción no hay text; términos sin duplicados', () => {
    const es = buildContext(
      { title: '', description: '  ', city: '' },
      [...OVIEDO, { term: 'Cámara Santa', kind: 'place' as const, translations: {}, id: 'dup' }],
      null,
    );
    expect(es.translation_terms).toBeUndefined();
    expect(es.text).toBeUndefined();
    expect(es.general.map((g) => g.key)).toEqual(['domain', 'city']);
    expect(es.terms.filter((t) => t === 'Cámara Santa')).toHaveLength(1);
  });
});

describe('buildStartConfig', () => {
  it('configuración exacta de §8.3 para un destino y para es; la clave no va en el mensaje', () => {
    const en = buildStartConfig({
      model: 'stt-rt-v6',
      sessionId: 'a1b2c3d4e5f6',
      targetLang: 'en',
      tourContext: tour,
      glossary: OVIEDO,
    });
    expect(en).toMatchObject({
      model: 'stt-rt-v6',
      audio_format: 'pcm_s16le',
      sample_rate: 16000,
      num_channels: 1,
      language_hints: ['es'],
      enable_endpoint_detection: true,
      max_endpoint_delay_ms: 1500,
      endpoint_latency_adjustment_level: 2,
      endpoint_sensitivity: 0.3,
      client_reference_id: 'rg_a1b2c3d4e5f6_en',
      translation: { type: 'one_way', target_language: 'en' },
    });
    expect(en.context.translation_terms?.length).toBe(OVIEDO.length);
    const es = buildStartConfig({
      model: 'stt-rt-v6',
      sessionId: 'a1b2c3d4e5f6',
      targetLang: null,
      tourContext: tour,
      glossary: [],
    });
    expect(es.translation).toBeUndefined();
    expect(es.context.translation_terms).toBeUndefined();
    expect(es.client_reference_id).toBe('rg_a1b2c3d4e5f6_es');
    expect(JSON.stringify(es)).not.toContain('api_key');
    // el retraso de endpoint se limita al rango documentado 500–3000
    const clamp = (ms: number) =>
      buildStartConfig({
        model: 'm',
        sessionId: 's',
        targetLang: null,
        tourContext: tour,
        glossary: [],
        maxEndpointDelayMs: ms,
      }).max_endpoint_delay_ms;
    expect([clamp(100), clamp(9000)]).toEqual([500, 3000]);
  });
});

/** Pasa un .jsonl por el parser y el segmentador real, como en el worker. */
function replay(name: string, lang: 'es' | 'en') {
  const parser = new SonioxParser();
  const segments: Segment[] = [];
  const partials: string[] = [];
  const seg = createSegmenter({
    lang,
    textFrom: lang === 'es' ? 'original' : 'translation',
    now: () => 0,
    uplinkMs: 0,
    streamStartWallMs: 0,
    onPartial: (p) => partials.push(p.text),
    onSegment: (s) => segments.push(s),
  });
  const events = lines(name).map((l) => parser.parse(l));
  for (const ev of events) if (ev.kind === 'tokens') seg.push(ev.tokens);
  return { events, segments, partials };
}

describe('SonioxParser con respuestas sintéticas', () => {
  it('flujo es: no finales que se revisan, finales, <end> y finished', () => {
    const { events, segments, partials } = replay('es-bienvenidos.synthetic.jsonl', 'es');
    expect(segments).toEqual([
      expect.objectContaining({ text: 'Bienvenidos a la Cámara Santa.', srcStartWallMs: 1500, srcEndWallMs: 3240 }),
    ]);
    expect(partials[0]).toBe('Bien');
    const last = events.at(-1);
    expect(last).toMatchObject({ kind: 'tokens', finished: true });
    const endEv = events[3];
    expect(endEv?.kind === 'tokens' && endEv.tokens.endpoint).toBe(true);
  });

  it('flujo en: separa original/translation; el tramo sale de los originales finales', () => {
    const { events, segments } = replay('en-bienvenidos.synthetic.jsonl', 'en');
    expect(segments).toEqual([
      expect.objectContaining({
        text: 'Welcome to the Holy Chamber.',
        srcStartWallMs: 1500,
        srcEndWallMs: 3240,
        flushReason: 'sentence',
      }),
    ]);
    const second = events[1];
    if (second?.kind !== 'tokens') throw new Error('esperaba tokens');
    expect(second.tokens.original.map((t) => t.text)).toEqual([' a', ' la']);
    expect(second.tokens.translation).toEqual([
      { text: 'Welcome', isFinal: true },
      { text: ' to the', isFinal: false },
    ]);
  });

  it('tolera tokens `none` (al original), <fin> (endpoint + finalized) y tokens sin tiempos', () => {
    const p = new SonioxParser();
    const [a, b, c] = lines('en-none-and-fin.synthetic.jsonl').map((l) => p.parse(l));
    if (a?.kind !== 'tokens' || b?.kind !== 'tokens' || c?.kind !== 'tokens') throw new Error('esperaba tokens');
    expect(a.tokens.original.map((t) => t.text)).toEqual(['Esto', ' es', ' OK']);
    expect(a.tokens.translation.map((t) => t.text).join('')).toBe('This is OK');
    expect(b).toMatchObject({ finalized: true, tokens: { endpoint: true, original: [], translation: [] } });
    expect(c.tokens.original[0]).toEqual({ text: ' sin', startMs: 700, endMs: 700, isFinal: true });
  });

  it('errores con código y tipo; reintentables 408/413/500/503; pong e inválidos', () => {
    const p = new SonioxParser();
    const evs = lines('errors.synthetic.jsonl').map((l) => p.parse(l));
    const errs = evs.flatMap((e) => (e.kind === 'error' ? [e.error] : []));
    expect(errs.map((e) => [e.code, e.retryable])).toEqual([
      ['402', false],
      ['408', true],
      ['429', false],
      ['503', true],
    ]);
    expect(errs[0]?.message).toContain('organization_balance_exhausted');
    expect(evs.slice(4).map((e) => e.kind)).toEqual(['pong', 'invalid', 'invalid']);
  });
});

describe('SonioxSttEngine contra un servidor WebSocket falso', () => {
  let server: WebSocketServer | null = null;
  afterEach(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    server = null;
  });

  async function fake(onConn: (ws: WebSocket, headers: Record<string, string | string[] | undefined>) => void) {
    server = new WebSocketServer({ port: 0 });
    server.on('connection', (ws, req) => onConn(ws, req.headers));
    await new Promise<void>((r) => server?.once('listening', () => r()));
    return `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  const cfg: SttStreamConfig = { targetLang: 'en', sampleRate: 16000, glossary: OVIEDO, context: tour };
  const engine = (wsUrl: string, keepaliveMs = 5000, onTokenLatency?: (s: string, ms: number) => void) =>
    new SonioxSttEngine({
      apiKey: 'test-key-not-real',
      wsUrl,
      model: 'stt-rt-v6',
      sessionId: 'a1b2c3d4e5f6',
      keepaliveMs,
      ...(onTokenLatency ? { onTokenLatency } : {}),
    });

  it('clave en Authorization, mensaje de inicio, audio binario, finalize al pausar, keepalive y cierre ordenado', async () => {
    const text: string[] = [];
    let audioBytes = 0;
    let auth: unknown;
    const url = await fake((ws, headers) => {
      auth = headers.authorization;
      ws.on('message', (data, isBinary) => {
        if (isBinary) {
          if (audioBytes === 0) for (const l of lines('en-bienvenidos.synthetic.jsonl').slice(0, 4)) ws.send(l);
          audioBytes += (data as Buffer).length;
          return;
        }
        const s = data.toString();
        text.push(s);
        if (s === '') {
          ws.send(JSON.stringify({ tokens: [], final_audio_proc_ms: 80, total_audio_proc_ms: 80, finished: true }));
          ws.close();
        }
      });
    });
    const latencies: number[] = [];
    const stream = await engine(url, 300, (_s, ms) => latencies.push(ms)).open(cfg);
    const got: SttTokens[] = [];
    stream.on('tokens', (t) => got.push(t));
    stream.write(new Int16Array(640));
    stream.write(new Int16Array(640));
    await new Promise((r) => setTimeout(r, 100));
    stream.pause();
    stream.write(new Int16Array(640)); // en pausa no se envía
    await new Promise((r) => setTimeout(r, 700));
    stream.resume();
    await stream.close();

    expect(auth).toBe('Bearer test-key-not-real');
    const start = JSON.parse(text[0] ?? '{}');
    expect(start).toMatchObject({ model: 'stt-rt-v6', translation: { type: 'one_way', target_language: 'en' } });
    expect(start.api_key).toBeUndefined();
    expect(audioBytes).toBe(2 * 640 * 2);
    expect(text).toContain(JSON.stringify({ type: 'finalize' }));
    expect(text).toContain(JSON.stringify({ type: 'keepalive' }));
    expect(text.at(-1)).toBe('');
    expect(got.some((t) => t.endpoint)).toBe(true);
    expect(
      got
        .flatMap((t) => t.translation.filter((x) => x.isFinal))
        .map((x) => x.text)
        .join(''),
    ).toBe('Welcome to the Holy Chamber.');
    expect(latencies.length).toBeGreaterThan(0);
  });

  it('una trama de error de Soniox y un cierre inesperado llegan como EngineError', async () => {
    const url = await fake((ws) => {
      ws.once('message', () => {
        ws.send(lines('errors.synthetic.jsonl')[0] ?? '');
        setTimeout(() => ws.close(1000), 20);
      });
    });
    const stream = await engine(url).open(cfg);
    const errors: EngineError[] = [];
    stream.on('error', (e) => errors.push(e));
    await new Promise((r) => setTimeout(r, 200));
    expect(errors.map((e) => e.code)).toEqual(['402', 'closed']);
    expect(errors[1]?.retryable).toBe(true);
    await stream.close();
  });

  it('no pierde respuestas que llegan en el mismo instante de la conexión', async () => {
    const url = await fake((ws) => {
      for (const l of lines('es-bienvenidos.synthetic.jsonl')) ws.send(l);
    });
    const stream = await engine(url).open({ ...cfg, targetLang: null });
    await new Promise((r) => setTimeout(r, 50));
    const got: SttTokens[] = [];
    stream.on('tokens', (t) => got.push(t));
    expect(
      got
        .flatMap((t) => t.original.filter((x) => x.isFinal))
        .map((x) => x.text)
        .join(''),
    ).toBe('Bienvenidos a la Cámara Santa.');
    await stream.close();
  });

  it('falla al conectar si el servidor no está', async () => {
    await expect(engine('ws://127.0.0.1:1').open(cfg)).rejects.toThrow();
  });
});

describe('createEngines', () => {
  const soniox = {
    apiKey: undefined as string | undefined,
    sttWsUrl: 'wss://x',
    ttsWsUrl: 'wss://y',
    sttModel: 'stt-rt-v6',
    ttsModel: 'tts-rt-v2',
  };
  const req = { engine: 'soniox-cascade', ttsProvider: 'soniox', sessionId: 'a1b2c3d4e5f6' } as const;
  it('la configuración mock manda; con clave, Soniox STT; y TTS Soniox con clave', () => {
    expect(createEngines(req, { sttEngine: 'mock', ttsProvider: 'mock', soniox, sonioxRecord: false }).stt.name).toBe(
      'mock',
    );
    const withKey = { ...soniox, apiKey: 'k' };
    expect(
      createEngines(req, { sttEngine: 'soniox-cascade', ttsProvider: 'mock', soniox: withKey, sonioxRecord: false }).stt
        .name,
    ).toBe('soniox');
    expect(() =>
      createEngines(req, { sttEngine: 'soniox-cascade', ttsProvider: 'mock', soniox, sonioxRecord: false }),
    ).toThrow(/SONIOX_API_KEY/);
    expect(() =>
      createEngines(req, { sttEngine: 'soniox-cascade', ttsProvider: 'soniox', soniox: withKey, sonioxRecord: false }),
    ).not.toThrow();
    expect(() =>
      createEngines(
        { ...req, engine: 'gemini-live' },
        { sttEngine: 'gemini-live', ttsProvider: 'mock', soniox: withKey, sonioxRecord: false },
      ),
    ).toThrow(/gemini/);
  });

  it('toPcmS16le no copia en little-endian', () => {
    const pcm = new Int16Array([1, -2, 300]);
    const buf = toPcmS16le(pcm);
    expect(buf.length).toBe(6);
    expect(buf.readInt16LE(2)).toBe(-2);
  });
});

// Prueba real opcional (no en CI): SONIOX_LIVE_TEST=1 SONIOX_API_KEY=… con fixtures/audio/catedral-es-60s.wav.
const LIVE_WAV = fileURLToPath(new URL('../../../fixtures/audio/catedral-es-60s.wav', import.meta.url));
describe.skipIf(!process.env.SONIOX_LIVE_TEST || !process.env.SONIOX_API_KEY)('Soniox real', () => {
  it('"Cámara Santa" en la transcripción y "Holy Chamber" en la traducción', { timeout: 120_000 }, async () => {
    if (!existsSync(LIVE_WAV)) throw new Error(`Falta ${LIVE_WAV} (grabación de los humanos)`);
    const wav = readFileSync(LIVE_WAV);
    const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1); // WAV PCM 16 kHz mono
    const mk = (targetLang: 'en' | null) =>
      new SonioxSttEngine({
        apiKey: process.env.SONIOX_API_KEY ?? '',
        wsUrl: process.env.SONIOX_WS_URL ?? 'wss://stt-rt.soniox.com/transcribe-websocket',
        model: process.env.SONIOX_STT_MODEL ?? 'stt-rt-v6',
        sessionId: 'livetest0001',
        recordDir: process.env.SONIOX_RECORD === '1' ? FIX('recorded') : undefined,
      }).open({ ...cfg(targetLang) });
    const cfg = (targetLang: 'en' | null): SttStreamConfig => ({
      targetLang,
      sampleRate: 16000,
      glossary: OVIEDO,
      context: tour,
    });
    const [es, en] = await Promise.all([mk(null), mk('en')]);
    let esText = '';
    let enText = '';
    es.on('tokens', (t) => {
      esText += t.original
        .filter((x) => x.isFinal)
        .map((x) => x.text)
        .join('');
    });
    en.on('tokens', (t) => {
      enText += t.translation
        .filter((x) => x.isFinal)
        .map((x) => x.text)
        .join('');
    });
    for (let i = 0; i < pcm.length; i += 640) {
      const chunk = pcm.slice(i, i + 640);
      es.write(chunk);
      en.write(chunk);
      await new Promise((r) => setTimeout(r, 40));
    }
    await Promise.all([es.close(), en.close()]);
    expect(esText).toContain('Cámara Santa');
    expect(enText).toContain('Holy Chamber');
  });
});
