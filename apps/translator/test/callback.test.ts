import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { createHttpCallback } from '../src/http/callback';

const log = pino({ level: 'silent' });
const summary = {
  sessionId: 'a1b2c3d4e5f6',
  endedReason: 'admin' as const,
  durationSec: 1,
  speakingSec: 0,
  costUsd: 0,
  sourceListenersPeak: 0,
  langs: {},
};

describe('callbacks worker → web', () => {
  it('reintenta 3 veces con Bearer y descarta sin lanzar', async () => {
    const fetch = vi.fn(async () => new Response('no', { status: 503 }));
    const cb = createHttpCallback({ baseUrl: 'http://web.test/', token: 'cb-token' }, log, {
      baseDelayMs: 1,
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect(await cb.summary(summary)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://web.test/api/internal/sessions/a1b2c3d4e5f6/summary');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer cb-token');
  });

  it('para al primer éxito', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const cb = createHttpCallback({ baseUrl: 'http://web.test', token: 't' }, log, { baseDelayMs: 1, fetch });
    expect(await cb.metrics({ sessionId: 'a1b2c3d4e5f6', buckets: [] })).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
