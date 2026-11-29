import type { CaptionEvent } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { correlateDelay, detectOnsets, type EnvelopePoint, envelopeDb, matchOnsets, rmsDb } from '../src/audio-onset';
import { analyzeLang, buildReport, percentile, type RunMeta, renderMarkdown, reportBaseName } from '../src/report';
import { concatPcm, encodeWav } from '../src/wav';

const RATE = 48000;
/** PCM con tonos de 440 Hz en los tramos [inicio, fin) en ms; silencio en el resto. */
function tones(totalMs: number, spans: [number, number][], amp = 6000): Int16Array {
  const out = new Int16Array((totalMs * RATE) / 1000);
  for (const [a, b] of spans) {
    for (let i = (a * RATE) / 1000; i < (b * RATE) / 1000; i++) {
      out[i] = Math.round(amp * Math.sin((2 * Math.PI * 440 * i) / RATE));
    }
  }
  return out;
}

/** Envolvente como la del colector: una trama de 10 ms por punto, llegando desde `t0`. */
function envelopeOf(pcm: Int16Array, t0: number): EnvelopePoint[] {
  return envelopeDb(pcm, RATE).map((db, i) => ({ t: t0 + i * 10, db }));
}

/** Lee un WAV PCM16 mono como lo escribe encodeWav. */
function readWav(buf: Buffer): Int16Array {
  const n = buf.readUInt32LE(40) / 2;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(44 + i * 2);
  return out;
}

describe('audio-onset con un WAV de tonos conocidos', () => {
  const spans: [number, number][] = [
    [500, 1500],
    [2000, 2600],
    [2700, 3200], // hueco de 100 ms: misma frase, no es un inicio nuevo
    [4000, 4030], // chasquido de 30 ms: no cuenta
    [5000, 6000],
  ];
  const wav = encodeWav(tones(7000, spans), RATE);
  const env = envelopeOf(readWav(wav), 10_000);

  it('rmsDb y envelopeDb', () => {
    expect(rmsDb(new Int16Array(10))).toBe(Number.NEGATIVE_INFINITY);
    expect(rmsDb(new Int16Array(0))).toBe(Number.NEGATIVE_INFINITY);
    expect(rmsDb(new Int16Array(100).fill(32767))).toBeCloseTo(0, 0);
    expect(env).toHaveLength(700);
  });

  it('detecta los inicios tras silencio, ignora huecos cortos y chasquidos', () => {
    expect(detectOnsets(env)).toEqual([10_500, 12_000, 15_000]);
  });

  it('empareja cada segmento con su inicio (o lo marca pegado / previsto)', () => {
    const m = matchOnsets(
      [
        { seq: 0, expectedStart: 10_450 }, // inicio real a 10 500
        { seq: 1, expectedStart: 12_100 }, // llega antes de lo previsto (12 000)
        { seq: 2, expectedStart: 12_700 }, // pegado al anterior: sin silencio, pero suena
        { seq: 3, expectedStart: 18_000 }, // no suena nada
        { seq: 4, expectedStart: 15_050 },
      ],
      env,
    );
    expect(m.map((x) => [x.seq, x.start, x.method])).toEqual([
      [0, 10_500, 'onset'],
      [1, 12_000, 'onset'],
      [2, 12_700, 'contiguous'],
      [4, 15_000, 'onset'],
      [3, 18_000, 'planned'],
    ]);
  });

  it('correlateDelay encuentra el desfase de la voz original', () => {
    const sent = tones(3000, [
      [100, 400],
      [700, 1500],
      [1900, 2100],
    ]);
    const sentDb = envelopeDb(sent, RATE);
    const received = envelopeOf(sent, 50_000 + 230); // llega 230 ms después
    expect(correlateDelay(sentDb, received, 50_000)).toBe(230);
    expect(correlateDelay([], received, 0)).toBeNull();
    expect(correlateDelay(sentDb, [], 0)).toBeNull();
  });
});

describe('report', () => {
  const meta: RunMeta = {
    startedAt: '2026-11-29T15:04:05.000Z',
    sha: 'abcdef1234',
    label: 'mock',
    environment: 'local',
    audio: { file: 'fixtures/audio/x.wav', synthetic: true, seconds: 45 },
    listeners: { requested: 5, connected: 5 },
    engine: 'mock',
    clock: { offsetMs: 0, method: 'same-host' },
    config: { max_endpoint_delay_ms: 1000 },
  };
  const final = (seq: number, srcEnd: number, planned: number, extra: Partial<CaptionEvent['audio']> = {}) =>
    ({
      v: 1,
      type: 'caption',
      sessionId: 'a1b2c3d4e5f6',
      lang: 'en',
      seq,
      kind: 'final',
      text: 't',
      srcStartMs: srcEnd - 3000,
      srcEndMs: srcEnd,
      emittedAtMs: planned,
      audio: { plannedStartMs: planned, durationMs: 2500, speed: 1, skipped: false, ...extra },
    }) as CaptionEvent;

  it('percentiles por rango más cercano', () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([3, 1, 2], 50)).toBe(2);
    expect(
      percentile(
        Array.from({ length: 100 }, (_, i) => i + 1),
        95,
      ),
    ).toBe(95);
  });

  it('retraso = inicio real recibido − srcEnd; descartados, velocidad, parciales y proporción de duración', () => {
    // Pista: voz que empieza 1 200 ms tras cada srcEnd.
    const ends = [10_000, 14_000, 18_000, 22_000];
    const pcm = tones(
      16_000,
      ends.map((e) => [e - 10_000 + 1200, e - 10_000 + 3200] as [number, number]),
    );
    const env = envelopeOf(pcm, 10_000);
    const captions: CaptionEvent[] = [
      ...ends.map((e, i) => final(i, e, e + 1150, { speed: i === 3 ? 1.2 : 1 })),
      final(4, 26_000, 27_000, { skipped: true, durationMs: 0 }),
      { ...final(0, 10_000, 0), kind: 'partial', emittedAtMs: 9_500, audio: undefined } as CaptionEvent,
    ];
    const r = analyzeLang({ lang: 'en', captions, envelope: env, lagHighAlerts: 1, ttfb: { p50: 200, p95: 310 } }, 0);
    expect(r).toMatchObject({
      segments: 5,
      measured: 4,
      p50: 1200,
      p95: 1200,
      max: 1200,
      skippedPct: 20,
      speedAvg: 1.05,
      partialP50: -500,
      ttfbP95: 310,
      lagHighAlerts: 1,
    });
    expect(r.methods.onset).toBe(4);
    expect(r.durationRatio).toBeCloseTo((4 * 2500) / (5 * 3000), 2);
    expect(r.ok).toBe(false); // 20 % descartados
    expect(r.failures).toEqual(['descartados 20 % ≥ 3 %']);
  });

  it('veredicto global, Markdown y nombre del fichero', () => {
    const env = envelopeOf(tones(4000, [[1500, 3000]]), 10_000);
    const ok = buildReport(
      meta,
      [{ lang: 'en', captions: [final(0, 10_000, 11_450)], envelope: env, lagHighAlerts: 0 }],
      180,
    );
    expect(ok.ok).toBe(true);
    const md = renderMarkdown(ok);
    expect(md).toContain('# Retraso — 2026-11-29 15:04 UTC — abcdef1234 — local — audio: sintético — oyentes: 5');
    expect(md).toContain('| es (voz original) | — | 180 |');
    expect(md).toContain('| en | 1 | 1500 | 1500 | 1500 | 0 | 1 |');
    expect(md).toContain('## Veredicto: ✅ cumple §8.5');
    expect(md).toContain('⚠️ Audio **sintético**');

    const bad = buildReport(meta, [{ lang: 'fr', captions: [], envelope: [], lagHighAlerts: 0 }], null);
    expect(bad.ok).toBe(false);
    expect(bad.failures).toEqual(['fr: sin segmentos medidos', 'es: voz original sin medir']);
    expect(renderMarkdown(bad)).toContain(
      '## Veredicto: ❌ no cumple (fr: sin segmentos medidos; es: voz original sin medir)',
    );

    expect(reportBaseName(new Date(2026, 10, 30, 0, 5), 'abcdef1234', 'Prueba 3 idiomas!')).toBe(
      '20261130-0005-abcdef1-prueba-3-idiomas',
    );
  });
});
