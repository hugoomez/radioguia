import type { StatusEvent } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { type AudioSink, type LaneResult, type LaneSegment, TtsLane } from '../src/audio/tts-lane';
import type { TtsEngine } from '../src/engines/types';
import { StatusPublisher } from '../src/session/status-publisher';

const base: StatusEvent = {
  v: 1,
  type: 'status',
  sessionId: 'a1b2c3d4e5f6',
  atMs: 0,
  state: 'live',
  guide: { connected: true, micPublished: true, speaking: false },
  sourceListeners: 0,
  langs: {},
  alert: 'none',
  elapsedSec: 0,
  speakingSec: 0,
  costUsd: 0,
  flagsTotal: 0,
};

describe('StatusPublisher', () => {
  it('a 1 Hz y, además, en cuanto cambia state o alert', async () => {
    let t = 0;
    let current = { ...base };
    const sent: StatusEvent[] = [];
    const p = new StatusPublisher({
      now: () => t,
      getStatus: () => current,
      publish: async (s) => {
        sent.push(s);
      },
    });
    const poll = async () => {
      p.poll();
      await p.flush();
    };
    await poll(); // primero: siempre
    expect(sent).toHaveLength(1);
    for (t = 100; t < 1000; t += 100) await poll();
    expect(sent).toHaveLength(1);
    current = { ...base, alert: 'lag_high' };
    t = 1050;
    await poll();
    expect(sent.at(-1)?.alert).toBe('lag_high'); // inmediato
    t = 1500;
    await poll();
    expect(sent).toHaveLength(2);
    t = 2050;
    await poll(); // 1 s después del último
    expect(sent).toHaveLength(3);
    current = { ...base, state: 'paused', alert: 'lag_high' };
    t = 2100;
    await poll();
    expect(sent.at(-1)?.state).toBe('paused');
    p.publishNow();
    await p.flush();
    expect(sent).toHaveLength(5);
    expect(p.published).toBe(5);
  });

  it('start/stop con temporizador real y flush espera a lo publicado', async () => {
    const sent: StatusEvent[] = [];
    const p = new StatusPublisher({
      getStatus: () => base,
      publish: async (s) => {
        await new Promise((r) => setTimeout(r, 5));
        sent.push(s);
      },
      intervalMs: 50,
      pollMs: 10,
    });
    p.start();
    await new Promise((r) => setTimeout(r, 130));
    p.stop();
    await p.flush();
    expect(sent.length).toBeGreaterThanOrEqual(2);
    const n = sent.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(sent).toHaveLength(n);
  });
});

describe('TtsLane · B07', () => {
  const RATE = 1000; // 1 muestra = 1 ms
  class Sink implements AudioSink {
    samples = 0;
    cleared = 0;
    enqueue(pcm: Int16Array): void {
      this.samples += pcm.length;
    }
    endSegment(): void {}
    queuedMs(): number {
      return this.samples;
    }
    clear(): void {
      this.cleared += 1;
      this.samples = 0;
    }
  }
  /** 200 ms de silencio, 500 de tono y 300 de silencio. */
  const tts: TtsEngine = {
    name: 'fake',
    sampleRate: RATE,
    warm: async () => undefined,
    async *synthesize(_text, o) {
      await new Promise((r) => setTimeout(r, o.signal ? 30 : 1));
      if (o.signal?.aborted) return;
      yield new Int16Array(200);
      yield new Int16Array(500).fill(3000);
      yield new Int16Array(300);
    },
  };

  it('recorta los silencios de los bordes según trimKeepMs (N1: 80 ms, N2/N3: 20 ms)', async () => {
    for (const [keep, expected] of [
      [null, 1000],
      [80, 80 + 500 + 80],
      [20, 20 + 500 + 20],
    ] as const) {
      const sink = new Sink();
      const results: LaneResult<LaneSegment>[] = [];
      const lane = new TtsLane({ lang: 'en', tts, sink, voice: 'v', onResult: (r) => results.push(r) });
      lane.push({ seq: 0, text: 'x', speed: 1, trimKeepMs: keep });
      await lane.idle();
      expect(sink.samples).toBe(expected);
      expect(results[0]).toMatchObject({ ok: true, durationMs: expected });
    }
  });

  it('resync: vacía la pista y la cola; lo pendiente sale como skipped', async () => {
    const sink = new Sink();
    const results: LaneResult<LaneSegment>[] = [];
    const lane = new TtsLane({ lang: 'de', tts, sink, voice: 'v', onResult: (r) => results.push(r) });
    lane.push({ seq: 0, text: 'a', speed: 1 });
    lane.push({ seq: 1, text: 'b', speed: 1 });
    lane.push({ seq: 2, text: 'c', speed: 1 });
    expect(lane.resync()).toBe(3);
    expect(sink.cleared).toBe(1);
    expect(results.map((r) => (r.ok ? 'ok' : r.reason))).toEqual(['skipped', 'skipped', 'skipped']);
    lane.push({ seq: 3, text: 'd', speed: 1.15 });
    await lane.idle();
    expect(results.at(-1)).toMatchObject({ ok: true, segment: { seq: 3, speed: 1.15 } });
    lane.close();
  });
});
