import { type RealtimeMessage, RealtimeMessageSchema } from '@radioguia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertGuideState, assertListenerState, assertProjectorState } from '../src/index';
import { DEMO_TIMELINE } from '../src/mock/demo-timeline';
import { MockGuideBroadcast } from '../src/mock/guide';
import { MockListenerSession } from '../src/mock/listener';
import { MockProjectorFeed } from '../src/mock/projector';
import { GUIDE_STATUSES, LISTENER_STATUSES, PROJECTOR_STATUSES, readMockParams } from '../src/mock/scenarios';

const timeline = DEMO_TIMELINE;
let emitted: RealtimeMessage[];
const onMessage = (m: RealtimeMessage) => emitted.push(m);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-04T10:00:00Z') });
  emitted = [];
});
afterEach(() => vi.useRealTimers());

describe('escenario demo', () => {
  it('produce al menos un final por idioma en 10 s simulados y todo valida', async () => {
    const p = new MockProjectorFeed({ sessionId: 'x', scenario: 'demo', timeline, onMessage });
    await p.init();
    await vi.advanceTimersByTimeAsync(10_000);
    for (const lang of ['es', 'en', 'fr', 'de']) {
      expect(
        emitted.some((m) => m.type === 'caption' && m.lang === lang && m.kind === 'final'),
        lang,
      ).toBe(true);
    }
    for (const m of emitted) expect(RealtimeMessageSchema.safeParse(m).success).toBe(true);
    assertProjectorState(p.store.get());
    expect(p.store.get().status).toBe('live');
    p.dispose();
  });

  it('los tiempos se reescriben al reloj actual y el bucle no termina la demo', async () => {
    const l = new MockListenerSession({ joinCode: 'oviedo', scenario: 'live', timeline, speed: 4, onMessage });
    await l.init();
    await vi.advanceTimersByTimeAsync(timeline.durationMs / 4 + 5_000);
    const status = emitted.filter((m) => m.type === 'status');
    expect(status.every((m) => m.type === 'status' && m.state === 'live')).toBe(true);
    const first = status[0];
    expect(first?.type === 'status' && Math.abs(first.atMs - Date.parse('2026-12-04T10:00:00Z')) < 2000).toBe(true);
    expect(l.store.get().status).toBe('live');
    l.dispose();
  });
});

describe('oyente', () => {
  it('ready → connecting → live, cambio de idioma y modo español', async () => {
    const l = new MockListenerSession({ joinCode: 'OVIEDO', scenario: 'demo', timeline, onMessage });
    await l.init();
    expect(l.store.get().status).toBe('ready');
    expect(l.store.get().joinInfo?.joinCode).toBe('OVIEDO');
    await l.actions.start();
    expect(l.store.get().status).toBe('connecting');
    await vi.advanceTimersByTimeAsync(800);
    expect(['waiting_guide', 'live']).toContain(l.store.get().status);
    await vi.advanceTimersByTimeAsync(15_000);
    const s = l.store.get();
    expect(s.status).toBe('live');
    expect(s.history.length).toBeGreaterThan(0);
    expect(s.history.every((h) => h.lang === 'en')).toBe(true);
    expect(s.lagMs).toBeGreaterThan(1000);
    await l.actions.setLang('de');
    expect(l.store.get().history.every((h) => h.lang === 'de')).toBe(true);
    await l.actions.setLang('es');
    expect(l.store.get().lagMs).toBeNull();
    expect(l.store.get().audio.usingOriginal).toBe(true);
    l.actions.setVolume(2);
    expect(l.store.get().audio.volume).toBe(1);
    assertListenerState(l.store.get());
    l.dispose();
  });

  it.each(LISTENER_STATUSES)('escenario estático %s', async (scenario) => {
    const l = new MockListenerSession({ joinCode: 'OVIEDO', scenario, timeline, onMessage });
    await l.init();
    const s = l.store.get();
    assertListenerState(s);
    expect(s.status).toBe(scenario);
    if (scenario === 'reconnecting') {
      expect(s.history.length).toBeGreaterThanOrEqual(3);
      expect(s.reconnectAttempt).toBe(2);
    }
    if (scenario === 'not_found') expect(s.joinInfo).toBeNull();
    l.dispose();
  });
});

describe('guía', () => {
  it('preflight → ready → live → pausa → fin', async () => {
    const g = new MockGuideBroadcast({ sessionId: 'abc', scenario: 'demo', timeline, onMessage });
    await g.init();
    expect(g.store.get().status).toBe('idle');
    await g.actions.runPreflight();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(g.store.get().status).toBe('ready');
    expect(g.store.get().checks.every((c) => c.state === 'ok')).toBe(true);
    await g.actions.goLive();
    await vi.advanceTimersByTimeAsync(8_000);
    const live = g.store.get();
    expect(live.status).toBe('live');
    expect(live.sourceCaption?.lang).toBe('es');
    expect(live.session?.langs.en).toBeDefined();
    g.actions.setMuted(true);
    expect(g.store.get().status).toBe('mic_muted');
    g.actions.setMuted(false);
    g.actions.pause();
    expect(g.store.get().status).toBe('paused');
    g.actions.resume();
    expect(g.store.get().status).toBe('live');
    await g.actions.end();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(g.store.get().status).toBe('ended');
    assertGuideState(g.store.get());
    g.dispose();
  });

  it.each(GUIDE_STATUSES)('escenario estático %s', async (scenario) => {
    const g = new MockGuideBroadcast({ sessionId: 'abc', scenario, timeline });
    await g.init();
    expect(g.store.get().status).toBe(scenario);
    assertGuideState(g.store.get());
    g.dispose();
  });
});

describe('proyector', () => {
  it('live muestra los 4 carriles con es primero; resumen y replay', async () => {
    const p = new MockProjectorFeed({ sessionId: 'x', scenario: 'live', timeline });
    await p.init();
    await vi.advanceTimersByTimeAsync(20_000);
    const s = p.store.get();
    expect(s.lanes.map((l) => l.lang)).toEqual(['es', 'en', 'fr', 'de']);
    expect(s.lanes.every((l) => l.history.length > 0)).toBe(true);
    expect(s.listenersTotal).toBeGreaterThan(0);
    p.actions.showSummary();
    expect(p.store.get().summary?.langs.en).toBeDefined();
    p.actions.startReplay();
    expect(p.store.get().status).toBe('replay');
    assertProjectorState(p.store.get());
    p.dispose();
  });

  it.each(PROJECTOR_STATUSES)('escenario estático %s', async (scenario) => {
    const p = new MockProjectorFeed({ sessionId: 'x', scenario, timeline });
    await p.init();
    expect(p.store.get().status).toBe(scenario);
    assertProjectorState(p.store.get());
    p.dispose();
  });
});

describe('parámetros de URL', () => {
  it('lee mock, speed y mute', () => {
    expect(readMockParams('?mock=reconnecting&speed=2&mute=1')).toEqual({
      scenario: 'reconnecting',
      speed: 2,
      mute: true,
    });
    expect(readMockParams('?mock=inventado')).toEqual({ scenario: 'demo', speed: 1, mute: false });
  });
});
