import { RpcError } from '@livekit/rtc-node';
import { BackfillResponseSchema, type CaptionEvent, type FlagEvent } from '@radioguia/contracts';
import { SeqRing } from '@radioguia/pipeline';
import { describe, expect, it, vi } from 'vitest';
import { handleBackfill, handlePing, RPC_BAD_REQUEST } from '../src/livekit/rpc';
import { FLAG_MIN_INTERVAL_MS, SessionControl } from '../src/session/control';

const cap = (lang: 'es' | 'en', seq: number, kind: 'final' | 'partial' = 'final'): CaptionEvent => ({
  v: 1,
  type: 'caption',
  sessionId: 'a1b2c3d4e5f6',
  lang,
  seq,
  kind,
  text: `${lang} ${seq}`,
  emittedAtMs: 1000 + seq,
});

describe('RPC rg.captions.backfill', () => {
  const ring = new SeqRing<CaptionEvent>(50);
  for (let i = 0; i < 70; i++) ring.push(cap('en', i));

  it('devuelve los finales posteriores a sinceSeq, en orden, como mucho 50, validados', () => {
    const out = JSON.parse(
      handleBackfill(JSON.stringify({ lang: 'en', sinceSeq: 64 }), { backfill: (r) => ring.since(r.sinceSeq) }),
    );
    expect(BackfillResponseSchema.parse(out).captions.map((c) => c.seq)).toEqual([65, 66, 67, 68, 69]);
    const all = JSON.parse(
      handleBackfill(JSON.stringify({ lang: 'en', sinceSeq: -1 }), { backfill: (r) => ring.since(r.sinceSeq) }),
    );
    expect(all.captions).toHaveLength(50);
    expect(all.captions[0].seq).toBe(20);
  });

  it('filtra por idioma, solo finales y seq > sinceSeq aunque el proveedor devuelva de más', () => {
    const mixed = [cap('en', 3), cap('es', 4), cap('en', 5, 'partial'), cap('en', 1), cap('en', 7)];
    const out = JSON.parse(handleBackfill(JSON.stringify({ lang: 'en', sinceSeq: 2 }), { backfill: () => mixed }));
    expect(out.captions.map((c: CaptionEvent) => c.seq)).toEqual([3, 7]);
  });

  it('petición mal formada → RpcError con código de aplicación', () => {
    for (const payload of ['no json', JSON.stringify({ lang: 'xx', sinceSeq: 0 }), JSON.stringify({ lang: 'en' })]) {
      try {
        handleBackfill(payload, { backfill: () => [] });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(RpcError);
        expect((e as RpcError).code).toBe(RPC_BAD_REQUEST);
      }
    }
  });

  it('rg.ping devuelve la hora del worker', () => {
    expect(JSON.parse(handlePing(() => 1234))).toEqual({ workerNowMs: 1234 });
    expect(JSON.parse(handlePing()).workerNowMs).toBeGreaterThan(0);
  });
});

describe('SessionControl', () => {
  it('reparte pause / resume / flush', () => {
    const h = { pause: vi.fn(), resume: vi.fn(), flush: vi.fn() };
    const c = new SessionControl(h, ['en']);
    for (const action of ['pause', 'resume', 'flush'] as const) c.handle({ v: 1, type: 'control', action, atMs: 0 });
    expect([h.pause.mock.calls.length, h.resume.mock.calls.length, h.flush.mock.calls.length]).toEqual([1, 1, 1]);
  });

  it('flags por idioma; 1 cada 5 s por oyente; idiomas fuera de la sesión no cuentan', () => {
    let t = 0;
    const c = new SessionControl({ pause() {}, resume() {}, flush() {} }, ['en', 'fr'], () => t);
    const f = (lang: FlagEvent['lang']): FlagEvent => ({ v: 1, type: 'flag', lang, seq: 3, reason: 'wrong_name' });
    expect(c.flag(f('en'), 'listener_a')).toBe(true);
    expect(c.flag(f('en'), 'listener_a')).toBe(false); // demasiado pronto
    expect(c.flag(f('fr'), 'listener_b')).toBe(true);
    expect(c.flag(f('de'), 'listener_c')).toBe(false); // de no está en la sesión
    t = FLAG_MIN_INTERVAL_MS;
    expect(c.flag(f('en'), 'listener_a')).toBe(true);
    expect(c.flagsByLang).toEqual({ en: 2, fr: 1 });
    expect(c.flagsTotal).toBe(3);
    expect(c.ignoredFlags).toBe(2);
  });
});
