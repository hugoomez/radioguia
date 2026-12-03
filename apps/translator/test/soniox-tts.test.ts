import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { type WebSocket, WebSocketServer } from 'ws';
import { createResampler, S16leDecoder } from '../src/audio/resample';
import { clampSpeed, SONIOX_TTS_SAMPLE_RATE, SonioxTtsEngine, SonioxTtsError } from '../src/engines/soniox/tts';

interface Msg {
  stream_id?: string;
  model?: string;
  language?: string;
  voice?: string;
  audio_format?: string;
  sample_rate?: number;
  speed?: number;
  text?: string;
  text_end?: boolean;
  cancel?: boolean;
  keep_alive?: boolean;
  api_key?: string;
  client_reference_id?: string;
}

/** PCM s16le de `n` muestras con valor `v`. */
const pcmBytes = (n: number, v: number) => {
  const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(v, i * 2);
  return b;
};

type Behaviour = (ws: WebSocket, cfg: Msg, text: Msg) => void;

/** Responde a cada stream con 3 trozos de audio (el 2.º partido en bytes impares), audio_end y terminated. */
const normal: Behaviour = (ws, cfg) => {
  const id = cfg.stream_id;
  const v = cfg.language === 'fr' ? 7 : 3;
  const all = pcmBytes(2400, v); // 100 ms a 24 kHz
  const parts = [all.subarray(0, 1601), all.subarray(1601, 3201), all.subarray(3201)];
  // Envíos encadenados (cada uno programa el siguiente): con temporizadores independientes, un runner cargado puede
  // dispararlos desordenados y, como el 1.er trozo tiene un número impar de bytes, el PCM saldría desalineado (#66).
  const step = (i: number) => {
    const p = parts[i];
    if (!p) {
      ws.send(JSON.stringify({ stream_id: id, audio: '', audio_end: true }));
      ws.send(JSON.stringify({ stream_id: id, terminated: true }));
      return;
    }
    ws.send(JSON.stringify({ stream_id: id, audio: p.toString('base64'), audio_end: false }));
    setTimeout(() => step(i + 1), 5);
  };
  setTimeout(() => step(0), 0);
};

describe('SonioxTtsEngine contra un servidor WebSocket falso', () => {
  let server: WebSocketServer | null = null;
  afterEach(async () => {
    for (const c of server?.clients ?? []) c.terminate();
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    server = null;
  });

  async function fake(behaviour: Behaviour) {
    const received: Msg[] = [];
    const headers: (string | undefined)[] = [];
    let connections = 0;
    server = new WebSocketServer({ port: 0 });
    server.on('connection', (ws, req) => {
      connections += 1;
      headers.push(req.headers.authorization);
      const cfgs = new Map<string, Msg>();
      ws.on('message', (data) => {
        const m = JSON.parse(data.toString()) as Msg;
        received.push(m);
        if (m.model && m.stream_id) cfgs.set(m.stream_id, m);
        if (m.text_end && m.stream_id) behaviour(ws, cfgs.get(m.stream_id) ?? {}, m);
        if (m.cancel) ws.send(JSON.stringify({ stream_id: m.stream_id, terminated: true }));
      });
    });
    await new Promise<void>((r) => server?.once('listening', () => r()));
    const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { url, received, headers, connections: () => connections };
  }

  const engine = (url: string, extra: { stallMs?: number; keepaliveMs?: number } = {}) =>
    new SonioxTtsEngine({
      apiKey: 'tts-key-not-real',
      wsUrl: url,
      model: 'tts-rt-v2',
      sessionId: 'a1b2c3d4e5f6',
      ...extra,
    });

  async function collect(it: AsyncIterable<Int16Array>) {
    const out: Int16Array[] = [];
    for await (const c of it) out.push(c);
    return out;
  }

  it('clave en Authorization; configuración por stream y texto con text_end; audio base64 → PCM 24 kHz', async () => {
    const srv = await fake(normal);
    const tts = engine(srv.url);
    const chunks = await collect(tts.synthesize('Welcome to Oviedo.', { lang: 'en', voice: 'Adrian', speed: 1.1 }));
    const samples = chunks.reduce((n, c) => n + c.length, 0);
    expect(samples).toBe(2400);
    expect(chunks.every((c) => c.every((x) => x === 3))).toBe(true);
    expect(tts.sampleRate).toBe(SONIOX_TTS_SAMPLE_RATE);
    expect(srv.headers).toEqual(['Bearer tts-key-not-real']);
    const [cfg, text] = srv.received;
    expect(cfg).toEqual({
      model: 'tts-rt-v2',
      language: 'en',
      voice: 'Adrian',
      audio_format: 'pcm_s16le',
      sample_rate: 24000,
      speed: 1.1,
      stream_id: 'rg_a1b2c3d4e5f6_en_1',
      client_reference_id: 'rg_a1b2c3d4e5f6_en',
    });
    expect(text).toEqual({ text: 'Welcome to Oviedo.', text_end: true, stream_id: 'rg_a1b2c3d4e5f6_en_1' });
    expect(srv.received.some((m) => m.api_key)).toBe(false);
    tts.close();
  });

  it('dos streams a la vez en la misma conexión se enrutan por stream_id; una conexión por idioma', async () => {
    const srv = await fake(normal);
    const tts = engine(srv.url);
    const [a, b, c] = await Promise.all([
      collect(tts.synthesize('one', { lang: 'en', voice: 'v', speed: 1 })),
      collect(tts.synthesize('two', { lang: 'en', voice: 'v', speed: 1 })),
      collect(tts.synthesize('un', { lang: 'fr', voice: 'v', speed: 1 })),
    ]);
    expect(a.flatMap((x) => [...x]).every((x) => x === 3)).toBe(true);
    expect(b.reduce((n, x) => n + x.length, 0)).toBe(2400);
    expect(c.flatMap((x) => [...x]).every((x) => x === 7)).toBe(true);
    expect(srv.connections()).toBe(2);
    const ids = new Set(srv.received.filter((m) => m.model).map((m) => m.stream_id));
    expect(ids.size).toBe(3);
    tts.close();
  });

  it('abortar manda cancel y termina sin error', async () => {
    const srv = await fake(() => undefined); // no responde nunca
    const tts = engine(srv.url);
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 50);
    const out = await collect(tts.synthesize('hola', { lang: 'de', voice: 'v', speed: 1, signal: ctrl.signal }));
    expect(out).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 30));
    expect(srv.received.some((m) => m.cancel === true)).toBe(true);
    tts.close();
  });

  it('abortado antes de tener conexión: termina enseguida sin abrir stream', async () => {
    const srv = await fake(() => undefined);
    const tts = engine(srv.url);
    const ctrl = new AbortController();
    ctrl.abort();
    const out = await collect(tts.synthesize('hola', { lang: 'de', voice: 'v', speed: 1, signal: ctrl.signal }));
    expect(out).toHaveLength(0);
    const late = new AbortController();
    const it = tts.synthesize('hola', { lang: 'fr', voice: 'v', speed: 1, signal: late.signal });
    const pending = collect(it);
    late.abort(); // durante la apertura de la conexión de fr
    const t0 = Date.now();
    expect(await pending).toHaveLength(0);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(srv.received.some((m) => m.model)).toBe(false);
    tts.close();
  });

  it('error de stream → SonioxTtsError; la conexión sigue sirviendo para el siguiente', async () => {
    let first = true;
    const srv = await fake((ws, cfg, text) => {
      if (first) {
        first = false;
        ws.send(
          JSON.stringify({
            stream_id: cfg.stream_id,
            error_code: 400,
            error_type: 'invalid_request',
            error_message: 'Bad voice',
          }),
        );
        ws.send(JSON.stringify({ stream_id: cfg.stream_id, terminated: true }));
        return;
      }
      normal(ws, cfg, text);
    });
    const tts = engine(srv.url);
    await expect(collect(tts.synthesize('x', { lang: 'en', voice: 'Nadie', speed: 1 }))).rejects.toMatchObject({
      name: 'SonioxTtsError',
      code: '400',
      retryable: false,
    });
    const ok = await collect(tts.synthesize('y', { lang: 'en', voice: 'Adrian', speed: 1 }));
    expect(ok.length).toBeGreaterThan(0);
    expect(srv.connections()).toBe(1);
    tts.close();
  });

  it('si se cae la conexión, los streams activos fallan y el siguiente reconecta', async () => {
    let drop = true;
    const srv = await fake((ws, cfg, text) => {
      if (drop) {
        drop = false;
        ws.terminate();
        return;
      }
      normal(ws, cfg, text);
    });
    const tts = engine(srv.url);
    const err = await collect(tts.synthesize('x', { lang: 'it', voice: 'v', speed: 1 })).catch((e) => e);
    expect(err).toBeInstanceOf(SonioxTtsError);
    expect(err.retryable).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    const ok = await collect(tts.synthesize('y', { lang: 'it', voice: 'v', speed: 1 }));
    expect(ok.length).toBeGreaterThan(0);
    expect(srv.connections()).toBe(2);
    tts.close();
  });

  it('un stream sin respuesta falla por tiempo (stalled) y se cancela', async () => {
    const srv = await fake(() => undefined);
    const tts = engine(srv.url, { stallMs: 80 });
    await expect(collect(tts.synthesize('x', { lang: 'pt', voice: 'v', speed: 1 }))).rejects.toMatchObject({
      code: 'stalled',
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(srv.received.some((m) => m.cancel)).toBe(true);
    tts.close();
  });

  it('warm abre la conexión; keep_alive cuando no hay streams; texto vacío no abre stream', async () => {
    const srv = await fake(normal);
    const tts = engine(srv.url, { keepaliveMs: 300 });
    await tts.warm('en');
    expect(srv.connections()).toBe(1);
    expect(await collect(tts.synthesize('   ', { lang: 'en', voice: 'v', speed: 1 }))).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 700));
    expect(srv.received.some((m) => m.keep_alive === true)).toBe(true);
    expect(srv.received.some((m) => m.model)).toBe(false);
    tts.close();
  });

  it('falla al conectar si el servidor no está', async () => {
    await expect(engine('ws://127.0.0.1:1').warm('en')).rejects.toBeInstanceOf(SonioxTtsError);
  });
});

describe('audio auxiliar', () => {
  it('clampSpeed al rango 0,7–1,3 de Soniox', () => {
    expect([clampSpeed(0.5), clampSpeed(1), clampSpeed(1.5)]).toEqual([0.7, 1, 1.3]);
  });

  it('S16leDecoder guarda el byte impar para el siguiente trozo', () => {
    const d = new S16leDecoder();
    const all = pcmBytes(3, -1234);
    const a = d.decode(all.subarray(0, 3));
    const b = d.decode(all.subarray(3));
    expect([...a, ...b]).toEqual([-1234, -1234, -1234]);
  });

  it('re-muestreo 24 → 48 kHz dobla las muestras; misma frecuencia no toca nada', () => {
    const rs = createResampler(24000, 48000);
    const out = [...rs.push(new Int16Array(2400).fill(1000)), ...rs.flush()];
    const n = out.reduce((s, c) => s + c.length, 0);
    expect(Math.abs(n - 4800)).toBeLessThanOrEqual(48);
    rs.close();
    const same = createResampler(48000, 48000);
    const pcm = new Int16Array([1, 2, 3]);
    expect(same.push(pcm)[0]).toBe(pcm);
    expect(same.flush()).toEqual([]);
    expect(same.push(new Int16Array(0))).toEqual([]);
  });
});

// Prueba real opcional (no en CI): SONIOX_LIVE_TEST=1 SONIOX_API_KEY=…
describe.skipIf(!process.env.SONIOX_LIVE_TEST || !process.env.SONIOX_API_KEY)('Soniox TTS real', () => {
  it('sintetiza una frase en inglés a 24 kHz', { timeout: 30_000 }, async () => {
    const tts = new SonioxTtsEngine({
      apiKey: process.env.SONIOX_API_KEY ?? '',
      wsUrl: process.env.SONIOX_TTS_WS_URL ?? 'wss://tts-rt.soniox.com/tts-websocket',
      model: process.env.SONIOX_TTS_MODEL ?? 'tts-rt-v2',
      sessionId: 'livetest0001',
    });
    let samples = 0;
    for await (const c of tts.synthesize('Welcome to the Holy Chamber of Oviedo Cathedral.', {
      lang: 'en',
      voice: process.env.DEFAULT_TTS_VOICE || 'Adrian',
      speed: 1,
    }))
      samples += c.length;
    tts.close();
    expect(samples / SONIOX_TTS_SAMPLE_RATE).toBeGreaterThan(1.5);
  });
});

describe('tope de síntesis simultáneas (B26)', () => {
  it('nunca hay más en vuelo que el tope, y las que esperan acaban sonando', async () => {
    const { ttsSlots } = await import('../src/engines/soniox/tts');
    ttsSlots.setMax(2);
    let peak = 0;
    const job = async () => {
      const release = await ttsSlots.acquire();
      peak = Math.max(peak, ttsSlots.inUse);
      await new Promise((r) => setTimeout(r, 20));
      release?.();
    };
    await Promise.all(Array.from({ length: 7 }, job));
    expect(peak).toBe(2);
    expect(ttsSlots.inUse).toBe(0);
    ttsSlots.setMax(4);
  });

  it('una síntesis cancelada mientras espera turno no se queda con la plaza', async () => {
    const { ttsSlots } = await import('../src/engines/soniox/tts');
    ttsSlots.setMax(1);
    const first = await ttsSlots.acquire();
    const ctrl = new AbortController();
    const waiting = ttsSlots.acquire(ctrl.signal);
    ctrl.abort();
    expect(await waiting).toBeNull();
    first?.();
    expect(ttsSlots.inUse).toBe(0);
    ttsSlots.setMax(4);
  });
});
