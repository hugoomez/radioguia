import { createSegmenter, type Segment } from '@radioguia/pipeline';
import { describe, expect, it } from 'vitest';
import { STT_SLOW_RETRY_MS, sttErrorPolicy } from '../src/engines/soniox/errors';
import type { EngineError, SttTokens, SttTranslateStream } from '../src/engines/types';
import { DailyBudget } from '../src/session/budget';
import { SttSupervisor, type SupervisorState } from '../src/session/rotation';
import { SessionTimeouts } from '../src/session/timeouts';

const err = (code: string, retryable = true): EngineError => ({ engine: 'soniox', code, message: code, retryable });

describe('sttErrorPolicy (BRIEFING §8.7)', () => {
  it.each([
    ['408', 1, 'reopen'],
    ['413', 1, 'reopen'],
    ['429', 1, 'degrade'],
    ['402', 1, 'degrade-all'],
    ['401', 1, 'degrade'],
    ['400', 1, 'degrade'],
    ['503', 1, 'retry'],
    ['500', 1, 'retry'],
    ['closed', 1, 'retry'],
  ])('%s (intento %i) → %s', (code, attempt, kind) => {
    expect(sttErrorPolicy(err(code), attempt).kind).toBe(kind);
  });

  it('5xx: esperas 0,5, 1, 2, 4 s y después degradado con sondeo cada 30 s', () => {
    const delays = [1, 2, 3, 4, 5, 6].map((n) => sttErrorPolicy(err('503'), n));
    expect(delays.map((d) => (d.kind === 'retry' ? [d.delayMs, d.degrade] : d.kind))).toEqual([
      [500, false],
      [1000, false],
      [2000, false],
      [4000, false],
      [STT_SLOW_RETRY_MS, true],
      [STT_SLOW_RETRY_MS, true],
    ]);
    expect(sttErrorPolicy(err('408'), 2).kind).toBe('retry'); // 408 repetido: con espera
    expect(sttErrorPolicy(err('418', false), 1).kind).toBe('degrade');
  });
});

/** Habla simulada: palabras con su hora global; cada frase acaba en punto y con endpoint. */
const SENTENCES = Array.from({ length: 12 }, (_, i) => `Frase número ${i + 1} de la visita.`);
interface Word {
  text: string;
  start: number;
  end: number;
  last: boolean;
}
function speech(): Word[] {
  const out: Word[] = [];
  let t = 0;
  for (const s of SENTENCES) {
    const ws = s.split(' ');
    ws.forEach((w, i) => {
      out.push({ text: i === 0 ? w : ` ${w}`, start: t, end: t + 300, last: i === ws.length - 1 });
      t += 300;
    });
    t += 400;
  }
  return out;
}

/** Flujo falso que "oye" desde que se abre: emite cada palabra (finales) cuando el audio global pasa por su final. */
class FakeStream implements SttTranslateStream {
  tokenCbs: ((t: SttTokens) => void)[] = [];
  errorCbs: ((e: EngineError) => void)[] = [];
  closed = false;
  private next = 0;
  constructor(
    private readonly words: Word[],
    private readonly g: { ms: number },
    private readonly openedAt: number,
  ) {
    while (this.next < words.length && (words[this.next]?.start ?? 0) < openedAt) this.next++;
  }
  on(ev: 'tokens' | 'error', cb: never): void {
    if (ev === 'tokens') this.tokenCbs.push(cb);
    else this.errorCbs.push(cb);
  }
  write(): void {
    if (this.closed) return;
    while (this.next < this.words.length && (this.words[this.next]?.end ?? 0) <= this.g.ms) {
      const w = this.words[this.next++] as Word;
      const tok = { text: w.text, startMs: w.start - this.openedAt, endMs: w.end - this.openedAt, isFinal: true };
      for (const cb of this.tokenCbs) cb({ original: [tok], translation: [], endpoint: w.last });
    }
  }
  fail(e: EngineError): void {
    for (const cb of this.errorCbs) cb(e);
  }
  pause(): void {}
  resume(): void {}
  async close(): Promise<void> {
    this.closed = true;
  }
}

function rig(opts: { rotateAfterMs?: number } = {}) {
  const g = { ms: 0 };
  const BASE = 1_000_000;
  const words = speech();
  const streams: FakeStream[] = [];
  const segments: Segment[] = [];
  const states: SupervisorState[] = [];
  const timers: { at: number; fn: () => void }[] = [];
  let startWall: number | null = null;
  const seg = createSegmenter({
    lang: 'es',
    textFrom: 'original',
    now: () => BASE + g.ms,
    uplinkMs: 0,
    streamStartWallMs: () => startWall,
    onSegment: (s) => {
      segments.push(s);
      sup.onSegmentCut(s.srcEndWallMs);
    },
  });
  const sup: SttSupervisor = new SttSupervisor({
    key: 'es',
    open: async () => {
      const s = new FakeStream(words, g, g.ms);
      streams.push(s);
      return s;
    },
    onTokens: (t) => seg.push(t),
    onStreamStart: (w) => {
      startWall = w;
    },
    onDiscontinuity: () => seg.flush('flush'),
    onState: (s) => states.push(s),
    now: () => BASE + g.ms,
    uplinkMs: 0,
    ...(opts.rotateAfterMs ? { rotateAfterMs: opts.rotateAfterMs } : {}),
    setTimer: (fn, ms) => timers.push({ at: g.ms + ms, fn }),
    clearTimer: () => undefined,
  });
  /** Avanza el audio en trozos de 40 ms (escribe, temporizadores, tick). */
  const run = async (untilMs: number) => {
    while (g.ms < untilMs) {
      g.ms += 40;
      sup.write(new Int16Array(640), BASE + g.ms);
      // Los temporizadores vencidos se ejecutan; los demás vuelven a la lista.
      const due = timers.filter((x) => x.at <= g.ms);
      const rest = timers.filter((x) => x.at > g.ms);
      timers.length = 0;
      timers.push(...rest);
      for (const t of due) t.fn();
      sup.tick();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  const total = words.at(-1)?.end ?? 0;
  return { sup, seg, segments, streams, states, run, total, g };
}

describe('SttSupervisor', () => {
  it('rotación preventiva: abre otro flujo en paralelo y cambia en el corte, sin huecos ni duplicados', async () => {
    const r = rig({ rotateAfterMs: 10_000 });
    await r.sup.start();
    await r.run(r.total + 1000);
    r.seg.flush();
    expect(r.sup.rotations).toBeGreaterThanOrEqual(2);
    expect(r.streams.length).toBe(r.sup.rotations + 1);
    expect(r.segments.map((s) => s.text)).toEqual(SENTENCES);
    // Tiempos coherentes en reloj de pared, sin saltos atrás.
    const ends = r.segments.map((s) => s.srcEndWallMs);
    expect([...ends].sort((a, b) => a - b)).toEqual(ends);
  });

  it('503: corta lo pendiente, reabre con espera y sigue; vuelve a ok', async () => {
    const r = rig();
    await r.sup.start();
    await r.run(5000);
    r.streams[0]?.fail(err('503'));
    expect(r.states).toEqual(['retrying']);
    await r.run(r.total + 1000);
    expect(r.states).toEqual(['retrying', 'ok']);
    expect(r.sup.reopens).toBe(1);
    expect(r.streams).toHaveLength(2);
    // Se pierde lo dicho durante el corte (≈ 0,5 s), el resto sigue.
    expect(r.segments.length).toBeGreaterThanOrEqual(SENTENCES.length - 2);
    expect(r.segments.at(-1)?.text).toBe(SENTENCES.at(-1));
  });

  it('429 → degradado sin reintentos; 402 → down-all', async () => {
    const a = rig();
    await a.sup.start();
    await a.run(2000);
    a.streams[0]?.fail(err('429', false));
    await a.run(20_000);
    expect(a.states).toEqual(['degraded']);
    expect(a.streams).toHaveLength(1);
    const b = rig();
    await b.sup.start();
    b.streams[0]?.fail(err('402', false));
    expect(b.sup.status).toBe('down-all');
  });

  it('caídas seguidas: tras 4 reintentos rápidos pasa a degradado y sigue sondeando', async () => {
    const r = rig();
    await r.sup.start();
    // Se cae a los pocos segundos de cada reapertura: no llega a estar sano 30 s seguidos.
    for (let i = 0; i < 5; i++) {
      r.streams.at(-1)?.fail(err('503'));
      await r.run(r.g.ms + 5000);
    }
    expect(r.states.filter((s) => s === 'degraded')).toHaveLength(1);
    expect(r.sup.status).toBe('degraded');
    // Sondeo lento (30 s): vuelve.
    await r.run(r.g.ms + 31_000);
    expect(r.sup.status).toBe('ok');
    // Y un fallo tras estar sano > 30 s vuelve a empezar por la espera corta.
    await r.run(r.g.ms + 31_000);
    r.streams.at(-1)?.fail(err('503'));
    expect(r.sup.status).toBe('retrying');
  });
});

describe('DailyBudget (AI_DAILY_BUDGET_USD)', () => {
  it('suma las sesiones del día; al superar el límite, exhausted; al cambiar de día vuelve a 0', () => {
    let now = Date.UTC(2026, 11, 4, 9);
    const b = new DailyBudget(20, () => now);
    let a = 12;
    b.track('s1', { costUsd: () => a });
    b.track('s2', { costUsd: () => 7 });
    expect(b.spentTodayUsd()).toBe(19);
    expect(b.exhausted()).toBe(false);
    a = 13.5;
    expect(b.exhausted()).toBe(true);
    // Repetir start de la misma sesión: lo gastado por la anterior no se pierde.
    b.track('s2', { costUsd: () => 0 });
    expect(b.spentTodayUsd()).toBe(20.5);
    now = Date.UTC(2026, 11, 5, 0, 1);
    expect(b.spentTodayUsd()).toBe(0);
    expect(new DailyBudget(0).exhausted()).toBe(false); // 0 = sin freno
  });
});

describe('SessionTimeouts', () => {
  it('guide_lost tras > 3 s sin micro (solo si el guía ya había estado); guide_timeout a los 10 min; aviso a los 230', () => {
    let now = 0;
    const t = new SessionTimeouts(240 * 60_000, () => now);
    const ev = (guideConnected: boolean, micPublished: boolean, listeners: number) =>
      t.evaluate({ guideConnected, micPublished, listeners, elapsedMs: now });
    expect(ev(false, false, 0).guideLost).toBe(false); // aún no había entrado
    now = 5000;
    expect(ev(true, true, 3).guideLost).toBe(false);
    now = 6000;
    expect(ev(true, false, 3).guideLost).toBe(false);
    now = 9001;
    expect(ev(true, false, 3).guideLost).toBe(true);
    // Se va el guía y no queda nadie: 10 min después, fin.
    now = 10_000;
    expect(ev(false, false, 0).guideTimeout).toBe(false);
    now = 10_000 + 10 * 60_000 - 1;
    expect(ev(false, false, 0).guideTimeout).toBe(false);
    now += 1;
    expect(ev(false, false, 0).guideTimeout).toBe(true);
    // Con oyentes no se cierra.
    const u = new SessionTimeouts(240 * 60_000, () => now);
    u.evaluate({ guideConnected: false, micPublished: false, listeners: 2, elapsedMs: 0 });
    now += 60 * 60_000;
    expect(u.evaluate({ guideConnected: false, micPublished: false, listeners: 2, elapsedMs: 0 }).guideTimeout).toBe(
      false,
    );
    expect(
      t.evaluate({ guideConnected: true, micPublished: true, listeners: 1, elapsedMs: 229 * 60_000 }).nearMaxDuration,
    ).toBe(false);
    expect(
      t.evaluate({ guideConnected: true, micPublished: true, listeners: 1, elapsedMs: 230 * 60_000 }).nearMaxDuration,
    ).toBe(true);
  });
});
