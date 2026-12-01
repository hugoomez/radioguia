import { type CaptionEvent, type StatusEvent, TimelineSchema } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { alignAudio, buildTimeline, downsample, REPLAY_SESSION_ID, type Recording, relativize } from '../src/export';
import { encodeWav } from '../src/wav';

const T0 = 1_800_000_000_000;
const caption = (over: Partial<CaptionEvent>): CaptionEvent => ({
  v: 1,
  type: 'caption',
  sessionId: 'a1b2c3d4e5f6',
  lang: 'en',
  seq: 287_000_001,
  kind: 'final',
  text: 'Welcome to the Cathedral of San Salvador in Oviedo.',
  srcStartMs: T0 + 1500,
  srcEndMs: T0 + 5100,
  emittedAtMs: T0 + 6000,
  audio: { plannedStartMs: T0 + 6200, durationMs: 3400, speed: 1, skipped: false },
  ...over,
});
const status = (atMs: number, state: StatusEvent['state'] = 'live'): StatusEvent => ({
  v: 1,
  type: 'status',
  sessionId: 'a1b2c3d4e5f6',
  atMs,
  state,
  guide: { connected: true, micPublished: true, speaking: true },
  sourceListeners: 1,
  langs: {},
  alert: 'none',
  elapsedSec: 6,
  speakingSec: 5,
  costUsd: 0.001,
  flagsTotal: 0,
});

describe('export de una grabación (B13)', () => {
  it('relativize: tiempos de pared → relativos al inicio y sessionId de la demo; seq y texto intactos', () => {
    const c = relativize(caption({}), T0) as CaptionEvent;
    expect(c).toMatchObject({
      sessionId: REPLAY_SESSION_ID,
      seq: 287_000_001,
      srcStartMs: 1500,
      srcEndMs: 5100,
      emittedAtMs: 6000,
      audio: { plannedStartMs: 6200, durationMs: 3400 },
    });
    expect((relativize(status(T0 + 1000), T0) as StatusEvent).atMs).toBe(1000);
    const p = relativize(caption({ kind: 'partial', audio: undefined, srcEndMs: undefined }), T0) as CaptionEvent;
    expect(p.audio).toBeUndefined();
    expect(p.srcEndMs).toBeUndefined();
  });

  it('buildTimeline: valida con TimelineSchema, ordena, source "recorded" y audio solo de las pistas grabadas', () => {
    const rec: Recording = {
      startedAt: T0,
      endedAt: T0 + 58_000,
      langs: ['es', 'en', 'fr'],
      messages: [
        { receivedAt: T0 + 6010, message: caption({}) },
        { receivedAt: T0 + 1000, message: status(T0 + 1000) },
        { receivedAt: T0 + 6020, message: caption({ lang: 'es', text: 'Bienvenidos.', audio: undefined }) },
        { receivedAt: T0 + 7000, message: { v: 1, type: 'control', action: 'pause', atMs: T0 + 7000 } },
      ],
      audio: { es: [{ t: T0 + 10, pcm: new Int16Array(480) }], en: [{ t: T0 + 20, pcm: new Int16Array(480) }] },
    };
    const tl = buildTimeline(rec);
    expect(() => TimelineSchema.parse(tl)).not.toThrow();
    expect(tl).toMatchObject({
      v: 1,
      name: 'demo-catedral',
      durationMs: 58_000,
      source: 'recorded',
      langs: ['es', 'en', 'fr'],
    });
    expect(tl.audio).toEqual({ es: 'es.wav', en: 'en.wav' });
    expect(tl.recordedAt).toBe(new Date(T0).toISOString());
    expect(tl.entries.map((e) => [e.atMs, e.message.type])).toEqual([
      [1000, 'status'],
      [6010, 'caption'],
      [6020, 'caption'],
      [58_000, 'status'],
    ]); // el control del guía no va a la línea de tiempo; al final, el status `ended` de normalizeTimeline
    expect(tl.entries.at(-1)?.message).toMatchObject({ type: 'status', state: 'ended' });
    const seqs = tl.entries
      .map((e) => e.message)
      .filter((m) => m.type === 'caption')
      .map((m) => m.seq);
    expect(seqs).toEqual([0, 0]); // seq de cada idioma desde 0 (el worker los saca del reloj)
    expect(tl.entries.every((e) => !('sessionId' in e.message) || e.message.sessionId === REPLAY_SESSION_ID)).toBe(
      true,
    );
  });

  it('alignAudio: cada trama en su sitio por su hora de llegada; huecos en silencio; ráfagas seguidas', () => {
    const RATE = 1000; // 1 muestra = 1 ms
    const fill = (v: number, n = 10) => new Int16Array(n).fill(v);
    const out = alignAudio(
      [
        { t: 1000 + 10, pcm: fill(1) }, // ocupa 0–10
        { t: 1000 + 50, pcm: fill(2) }, // 40–50 (hueco 10–40 en silencio)
        { t: 1000 + 52, pcm: fill(3) }, // llegó en ráfaga: va detrás, 50–60
        { t: 1000 + 990, pcm: fill(4) }, // 980–990
      ],
      1000,
      1000,
      RATE,
      200,
    );
    expect(out.length).toBe(1000);
    expect([out[0], out[9], out[10], out[39], out[40], out[49], out[50], out[59], out[60], out[985]]).toEqual([
      1, 1, 0, 0, 2, 2, 3, 3, 0, 4,
    ]);
  });

  it('alignAudio: si la deriva acumulada supera el máximo, se reajusta a la hora de llegada', () => {
    const chunks = Array.from({ length: 30 }, () => ({ t: 1000 + 100, pcm: new Int16Array(10).fill(7) }));
    const out = alignAudio(chunks, 1000, 1000, 1000, 50);
    // No se va arrastrando hasta el final: tras 50 ms de deriva vuelve a su sitio.
    expect(out.slice(300).every((v) => v === 0)).toBe(true);
  });

  it('alignAudio: tramas antes del inicio o después del final se descartan', () => {
    const out = alignAudio(
      [
        { t: 900, pcm: new Int16Array(10).fill(1) },
        { t: 3000, pcm: new Int16Array(10).fill(2) },
      ],
      1000,
      100,
      1000,
    );
    expect(out.length).toBe(100);
    expect(out.every((v) => v === 0)).toBe(true);
  });

  it('downsample: 48 → 24 kHz promediando pares; misma frecuencia no toca; factor no entero falla', () => {
    expect([...downsample(new Int16Array([2, 4, 10, 20, 7]), 48000, 24000)]).toEqual([3, 15]);
    const same = new Int16Array([1, 2]);
    expect(downsample(same, 48000, 48000)).toBe(same);
    expect(() => downsample(same, 48000, 44100)).toThrow();
  });

  it('encodeWav', () => {
    const w = encodeWav(new Int16Array([5, -5]), 48000);
    expect([w.toString('ascii', 0, 4), w.readUInt32LE(24), w.readUInt32LE(40), w.readInt16LE(46)]).toEqual([
      'RIFF',
      48000,
      4,
      -5,
    ]);
  });
});
