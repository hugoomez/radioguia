import type { TargetLang } from '@radioguia/contracts';
import { describe, expect, it, vi } from 'vitest';
import { type AudioSink, type LaneResult, type LaneSegment, MAX_IN_FLIGHT, TtsLane } from '../src/audio/tts-lane';
import { MockTtsEngine, mockTtsDurationMs } from '../src/engines/mock/tts';
import type { TtsEngine, TtsOptions } from '../src/engines/types';

const RATE = 48000;

/** Pista falsa: guarda el orden en que llega el audio; `played` simula lo que ya sonó. */
class FakeSink implements AudioSink {
  readonly chunks: Int16Array[] = [];
  samples = 0;
  played = 0;
  segmentsEnded = 0;
  enqueue(pcm: Int16Array, sampleRate: number): void {
    expect(sampleRate).toBe(RATE);
    this.chunks.push(pcm);
    this.samples += pcm.length;
  }
  endSegment(): void {
    this.segmentsEnded += 1;
  }
  queuedMs(): number {
    return ((this.samples - this.played) * 1000) / RATE;
  }
  /** Marca de cada trozo (el TTS falso rellena con el seq). */
  get order(): number[] {
    const out: number[] = [];
    for (const c of this.chunks) if (out.at(-1) !== c[0]) out.push(c[0] ?? -1);
    return out;
  }
}

interface Plan {
  ttfbMs?: number;
  chunks?: number;
  gapMs?: number;
  /** Cuántos intentos fallan antes de dar audio (Infinity = siempre). */
  fails?: number;
  /** Falla después de dar el primer trozo. */
  failMidway?: boolean;
}

/** TTS controlable: cada texto "s<seq>" tiene su plan; los trozos van rellenos con el seq. */
class FakeTts implements TtsEngine {
  readonly name = 'fake';
  readonly sampleRate = RATE;
  active = 0;
  maxActive = 0;
  calls: string[] = [];
  readonly attempts = new Map<string, number>();
  healthy = true;
  constructor(private readonly plans: Record<string, Plan> = {}) {}
  async warm(_l: TargetLang): Promise<void> {
    if (!this.healthy) throw new Error('caído');
  }
  async *synthesize(text: string, opts: TtsOptions): AsyncIterable<Int16Array> {
    this.calls.push(text);
    const n = (this.attempts.get(text) ?? 0) + 1;
    this.attempts.set(text, n);
    const plan = this.plans[text] ?? {};
    this.active += 1;
    this.maxActive = Math.max(this.maxActive, this.active);
    try {
      await sleep(plan.ttfbMs ?? 5);
      if (!this.healthy || n <= (plan.fails ?? 0)) throw new Error(`fallo ${text}`);
      const seq = Number(text.slice(1)) || 0;
      for (let i = 0; i < (plan.chunks ?? 3); i++) {
        if (opts.signal?.aborted) return;
        yield new Int16Array(480).fill(seq);
        if (plan.failMidway && i === 0) throw new Error('corte a mitad');
        await sleep(plan.gapMs ?? 1);
      }
    } finally {
      this.active -= 1;
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seg = (seq: number, text = `s${seq}`, speed = 1): LaneSegment => ({ seq, text, speed });

function lane(tts: TtsEngine, extra: { probeBackoffMs?: number[] } = {}) {
  const sink = new FakeSink();
  const results: LaneResult<LaneSegment>[] = [];
  const modes: string[] = [];
  const ttfbs: number[] = [];
  const l = new TtsLane<LaneSegment>({
    lang: 'en',
    tts,
    sink,
    voice: 'Adrian',
    onResult: (r) => results.push(r),
    onModeChange: (m) => modes.push(m),
    onTtfb: (ms) => ttfbs.push(ms),
    ...extra,
  });
  return { l, sink, results, modes, ttfbs };
}

describe('TtsLane', () => {
  it('orden garantizado aunque el segmento 2 termine antes que el 1', async () => {
    const tts = new FakeTts({ s1: { ttfbMs: 120, chunks: 4 }, s2: { ttfbMs: 5, chunks: 2 } });
    const { l, sink, results } = lane(tts);
    l.push(seg(1));
    l.push(seg(2));
    await vi.waitFor(() => expect(results).toHaveLength(2), { timeout: 2000 });
    expect(sink.order).toEqual([1, 2]);
    expect(results.map((r) => r.segment.seq)).toEqual([1, 2]);
    // s2 se sintetizó mientras s1 esperaba (en paralelo), pero sonó después.
    expect(tts.maxActive).toBe(2);
    const [r1, r2] = results;
    if (!r1?.ok || !r2?.ok) throw new Error('esperaba éxitos');
    expect(r2.plannedStartMs).toBeGreaterThanOrEqual(r1.plannedStartMs + r1.durationMs - 5);
    expect(sink.segmentsEnded).toBe(2);
  });

  it(`nunca más de ${MAX_IN_FLIGHT} síntesis en vuelo`, async () => {
    const tts = new FakeTts(
      Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`s${i}`, { ttfbMs: 20 + (i % 3) * 15 }])),
    );
    const { l, sink, results } = lane(tts);
    for (let i = 1; i <= 6; i++) l.push(seg(i));
    await vi.waitFor(() => expect(results).toHaveLength(6), { timeout: 3000 });
    expect(tts.maxActive).toBeLessThanOrEqual(MAX_IN_FLIGHT);
    expect(l.maxObservedInFlight).toBeLessThanOrEqual(MAX_IN_FLIGHT);
    expect(sink.order).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('un segmento que llega desordenado suena en su sitio por seq', async () => {
    const tts = new FakeTts({ s1: { ttfbMs: 50 } });
    const { l, sink, results } = lane(tts);
    l.push(seg(1));
    l.push(seg(4));
    l.push(seg(3)); // el 4 ya se está sintetizando, pero suena después del 3
    await vi.waitFor(() => expect(results).toHaveLength(3), { timeout: 2000 });
    expect(sink.order).toEqual([1, 3, 4]);
  });

  it('queuedMs coherente: estimación antes de sintetizar, audio real después, y baja al sonar', async () => {
    const mock = new MockTtsEngine({ ttfbMs: 30 });
    const { l, sink, results } = lane(mock);
    const text = 'Welcome to the Cathedral of San Salvador in Oviedo.';
    expect(l.queuedMs()).toBe(0);
    l.push(seg(0, text));
    // Antes de que llegue audio: la estimación chars / 15.
    expect(l.queuedMs()).toBe(mockTtsDurationMs(text, 1));
    await vi.waitFor(() => expect(results).toHaveLength(1));
    const r = results[0];
    if (!r?.ok) throw new Error('esperaba éxito');
    expect(r.durationMs).toBe(mockTtsDurationMs(text, 1));
    expect(l.queuedMs()).toBe(r.durationMs); // todo en la pista, nada sonado
    sink.played = sink.samples / 2;
    expect(l.queuedMs()).toBe(Math.round(r.durationMs / 2));
    expect(l.pending).toBe(0);
  });

  it('mide TTFB y duración; plannedStartMs = ahora + cola de la pista', async () => {
    const tts = new FakeTts({ s1: { ttfbMs: 60, chunks: 5 } });
    const { l, results, ttfbs } = lane(tts);
    const t0 = Date.now();
    l.push(seg(1));
    await vi.waitFor(() => expect(results).toHaveLength(1));
    const r = results[0];
    if (!r?.ok) throw new Error('esperaba éxito');
    expect(ttfbs[0]).toBeGreaterThanOrEqual(50);
    expect(r.ttfbMs).toBe(ttfbs[0]);
    expect(r.durationMs).toBe(50); // 5 trozos de 10 ms
    expect(r.plannedStartMs).toBeGreaterThanOrEqual(t0 + 50);
  });

  it('reintento inmediato una vez: si el segundo intento va bien, no hay degradación', async () => {
    const tts = new FakeTts({ s1: { fails: 1 } });
    const { l, results, modes } = lane(tts);
    l.push(seg(1));
    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]).toMatchObject({ ok: true, attempts: 2 });
    expect(modes).toEqual([]);
  });

  it('dos fallos → degraded: lo que queda sale sin voz; la sonda lo recupera sin intervención', async () => {
    const tts = new FakeTts();
    // Caído desde el principio: ni los segmentos ni la sonda dan audio hasta que la prueba lo "arregla".
    tts.healthy = false;
    const { l, results, modes } = lane(tts, { probeBackoffMs: [30, 30] });
    l.push(seg(1));
    l.push(seg(2));
    await vi.waitFor(() => expect(modes).toEqual(['degraded']));
    expect(results.map((r) => [r.segment.seq, r.ok ? 'ok' : r.reason])).toEqual([
      [1, 'tts_failed'],
      [2, 'degraded'],
    ]);
    expect(results[0]).toMatchObject({ attempts: 2 });
    expect(l.degraded).toBe(true);
    l.push(seg(3));
    expect(results.at(-1)).toMatchObject({ ok: false, reason: 'degraded' });
    // El motor sigue caído un rato: la sonda reintenta con espera y no recupera.
    await sleep(80);
    expect(l.degraded).toBe(true);
    tts.healthy = true;
    await vi.waitFor(() => expect(modes).toEqual(['degraded', 'normal']), { timeout: 2000 });
    l.push(seg(4));
    await vi.waitFor(() => expect(results.at(-1)).toMatchObject({ ok: true, segment: { seq: 4 } }));
    l.close();
  });

  it('si ya sonó parte del segmento no se reintenta (no se repite audio)', async () => {
    const tts = new FakeTts({ s1: { failMidway: true } });
    const { l, sink, results } = lane(tts, { probeBackoffMs: [10_000] });
    l.push(seg(1));
    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]).toMatchObject({ ok: false, reason: 'tts_failed', attempts: 1 });
    expect(sink.chunks).toHaveLength(1);
    expect(sink.segmentsEnded).toBe(1);
    l.close();
  });

  it('cancelAll e idle', async () => {
    const tts = new FakeTts({ s1: { ttfbMs: 100 }, s2: { ttfbMs: 100 } });
    const { l, results } = lane(tts);
    l.push(seg(1));
    l.push(seg(2));
    const idle = l.idle();
    l.cancelAll();
    await idle;
    expect(results.map((r) => (r.ok ? 'ok' : r.reason))).toEqual(['cancelled', 'cancelled']);
    expect(l.pending).toBe(0);
    await l.idle(); // vacío: resuelve enseguida
    l.close();
    l.push(seg(3)); // cerrado: se ignora
    expect(results).toHaveLength(2);
  });
});

describe('cola del segmento que suena', () => {
  it('cuenta lo que aún falta por sintetizar (antes solo lo ya empujado: se aceleraba tarde)', async () => {
    const tts: TtsEngine = {
      name: 'lento',
      sampleRate: RATE,
      warm: async () => undefined,
      async *synthesize() {
        yield new Int16Array(RATE / 10);
        await sleep(300);
        yield new Int16Array(RATE / 10);
      },
    };
    const lane = new TtsLane({ lang: 'en', tts, voice: 'v', sink: new FakeSink(), onResult: () => undefined });
    lane.push({ seq: 0, text: 'x'.repeat(75), speed: 1 }); // ≈ 5 s de voz
    await sleep(60);
    expect(lane.queuedMs()).toBeGreaterThan(4500);
    expect(lane.queuedMs()).toBeLessThan(5500);
    lane.close();
  });
});
