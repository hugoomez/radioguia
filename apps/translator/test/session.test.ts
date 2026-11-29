import type { StartSessionRequest } from '@radioguia/contracts';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { canTransition, TourSession } from '../src/session/TourSession';

const req: StartSessionRequest = {
  sessionId: 'a1b2c3d4e5f6',
  roomName: 'rg_a1b2c3d4e5f6',
  livekit: { serverUrl: 'ws://localhost:7880', token: 't' },
  sourceLang: 'es',
  targetLangs: ['en'],
  glossary: [],
  tourContext: { title: 'Visita', description: '', city: 'Oviedo' },
  voices: {},
  engine: 'mock',
  ttsProvider: 'mock',
  limits: { maxDurationMin: 1, lazyTts: false, captionsOnly: false },
  isDemo: false,
  callback: { baseUrl: 'http://localhost:3000', token: 'cb' },
};

const callback = () => ({ metrics: vi.fn(async () => true), summary: vi.fn(async () => true) });

describe('TourSession', () => {
  it('máquina de estados starting → live ⇄ paused → ending → ended | error', () => {
    expect(canTransition('starting', 'live')).toBe(true);
    expect(canTransition('live', 'paused')).toBe(true);
    expect(canTransition('paused', 'live')).toBe(true);
    expect(canTransition('paused', 'ending')).toBe(true);
    expect(canTransition('ending', 'ended')).toBe(true);
    expect(canTransition('live', 'error')).toBe(true);
    expect(canTransition('ended', 'live')).toBe(false);
    expect(canTransition('error', 'starting')).toBe(false);
    expect(canTransition('starting', 'paused')).toBe(false);
  });

  it('pausa, reanuda y para una sola vez', async () => {
    const cb = callback();
    const s = new TourSession({ req, log: pino({ level: 'silent' }), callback: cb });
    await s.start();
    expect(s.state).toBe('live');
    expect(s.pause()).toBe(true);
    expect(s.state).toBe('paused');
    expect(s.pause()).toBe(false);
    expect(s.resume()).toBe(true);
    await Promise.all([s.stop('admin'), s.stop('guide_ended')]);
    expect(s.state).toBe('ended');
    expect(cb.summary).toHaveBeenCalledTimes(1);
    expect(s.stats().endedReason).toBe('admin');
  });

  it('se para sola al llegar a maxDurationMin', async () => {
    vi.useFakeTimers();
    try {
      const cb = callback();
      const s = new TourSession({ req, log: pino({ level: 'silent' }), callback: cb });
      await s.start();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(s.state).toBe('ended');
      expect(cb.summary).toHaveBeenCalledWith(expect.objectContaining({ endedReason: 'timeout' }));
    } finally {
      vi.useRealTimers();
    }
  });
});
