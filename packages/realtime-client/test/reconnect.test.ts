// Reconexión y continuidad (plan A12) con temporizadores falsos.
import { DisconnectReason, type LocalAudioTrack, type Room } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { measureOffset } from '../src/livekit/clock';
import { LiveKitGuideBroadcast } from '../src/livekit/guide';
import { LiveKitListenerSession } from '../src/livekit/listener';
import { Reconnector, reconnectDelay } from '../src/livekit/reconnect';
import type { EnvironmentPort } from '../src/livekit/visibility';
import { caption, creds, FakeApi, FakeAudio, FakeRoom, FakeWakeLock, status } from './fakes';

class FakeEnv implements EnvironmentPort {
  visible = true;
  online = true;
  private vis: ((v: boolean) => void)[] = [];
  private net: ((o: boolean) => void)[] = [];
  isVisible = () => this.visible;
  isOnline = () => this.online;
  onVisibility(fn: (v: boolean) => void) {
    this.vis.push(fn);
    return () => {};
  }
  onNetwork(fn: (o: boolean) => void) {
    this.net.push(fn);
    return () => {};
  }
  setVisible(v: boolean) {
    this.visible = v;
    for (const f of this.vis) f(v);
  }
  setOnline(o: boolean) {
    this.online = o;
    for (const f of this.net) f(o);
  }
}

/** Corta la sala "desde fuera" (como si la red se cayera): Disconnected con motivo distinto de CLIENT_INITIATED. */
const drop = (r: FakeRoom) => {
  r.state = 'disconnected';
  r.emit('disconnected', DisconnectReason.SIGNAL_CLOSE);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Reconnector', () => {
  it('esperas 0,5 / 1 / 2 / 4 / 8 s y luego cada 10 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(reconnectDelay)).toEqual([500, 1000, 2000, 4000, 8000, 10_000, 10_000]);
  });

  it('reintenta con esa secuencia hasta que conecta; kick adelanta; canRetry=false espera', async () => {
    const at: number[] = [];
    const t0 = Date.now();
    let okAfter = 4;
    let can = true;
    const r = new Reconnector({
      attempt: async () => {
        at.push(Date.now() - t0);
        return at.length >= okAfter;
      },
      canRetry: () => can,
    });
    r.start();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(at).toEqual([500, 1500, 3500, 7500]);
    expect(r.active).toBe(false);

    at.length = 0;
    okAfter = 99;
    can = false;
    const t1 = Date.now();
    r.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(at).toEqual([]);
    can = true;
    r.kick();
    await vi.advanceTimersByTimeAsync(0);
    expect(at).toHaveLength(1);
    expect(Date.now() - t1).toBeLessThan(3100);
    r.stop();
  });
});

describe('oyente: reconexión', () => {
  let rooms: FakeRoom[];
  let queue: FakeRoom[];
  let api: FakeApi;
  let env: FakeEnv;
  const room = () => rooms.at(-1) as FakeRoom;

  async function live() {
    const s = new LiveKitListenerSession({
      joinCode: 'OVIEDO',
      initialLang: 'en',
      deps: {
        api,
        env,
        audio: new FakeAudio(),
        wakeLock: new FakeWakeLock(),
        createRoom: () => {
          const r = queue.shift() ?? new FakeRoom();
          r.addParticipant('translator', ['tr-en']);
          rooms.push(r);
          return r as unknown as Room;
        },
        anonId: () => 'abcdefghijklmnop',
        isSupported: () => true,
      },
    });
    await s.init();
    await s.actions.start();
    room().sendData(status());
    return s;
  }

  beforeEach(() => {
    rooms = [];
    queue = [];
    api = new FakeApi();
    env = new FakeEnv();
  });

  it('corte → reconnecting con intento visible; token nuevo con el mismo anonId; backfill sin duplicados', async () => {
    const s = await live();
    room().sendData(caption('en', 0, 'final', 'Uno.'));
    room().sendData(caption('en', 1, 'final', 'Dos.'));
    drop(room());
    expect(s.store.get()).toMatchObject({ status: 'reconnecting', current: { text: 'Dos.' } });
    expect(s.store.get().history).toHaveLength(2);

    // El siguiente room responde al backfill con lo emitido durante el corte (y repite el 1).
    const next = new FakeRoom();
    next.rpcResponse = (method, payload) => {
      if (method === 'rg.ping') return JSON.stringify({ workerNowMs: Date.now() });
      expect(JSON.parse(payload)).toEqual({ lang: 'en', sinceSeq: 1 });
      return JSON.stringify({ captions: [caption('en', 1, 'final', 'Dos.'), caption('en', 2, 'final', 'Tres.')] });
    };
    queue.push(next);
    await vi.advanceTimersByTimeAsync(499);
    expect(api.tokenCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10);
    expect(api.tokenCalls).toHaveLength(2);
    expect(api.tokenCalls[1]?.anonId).toBe('abcdefghijklmnop');
    expect(s.store.get().reconnectAttempt).toBe(0);
    room().sendData(status());
    await vi.advanceTimersByTimeAsync(10);
    expect(s.store.get().status).toBe('live');
    expect(s.store.get().history.map((l) => l.text)).toEqual(['Uno.', 'Dos.', 'Tres.']);
    s.dispose();
  });

  it('si el token falla, sigue reintentando y muestra el número de intento', async () => {
    const s = await live();
    drop(room());
    api.tokenError = new (await import('@radioguia/contracts')).ApiError('INTERNAL', 'caído', 0);
    await vi.advanceTimersByTimeAsync(500 + 1000 + 10);
    expect(s.store.get()).toMatchObject({ status: 'reconnecting', reconnectAttempt: 2 });
    api.tokenError = null;
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.store.get().reconnectAttempt).toBe(0);
    s.dispose();
  });

  it('offline del navegador → offline; online → reintento inmediato', async () => {
    const s = await live();
    env.setOnline(false);
    drop(room());
    expect(s.store.get().status).toBe('offline');
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.tokenCalls).toHaveLength(1);
    env.setOnline(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.tokenCalls).toHaveLength(2);
    room().sendData(status());
    expect(s.store.get().status).toBe('live');
    s.dispose();
  });

  it('volver de segundo plano con el audio parado → backgrounded; resumeLocal lo arranca', async () => {
    const s = await live();
    env.setVisible(false);
    room().canPlaybackAudio = false;
    env.setVisible(true);
    expect(s.store.get().status).toBe('backgrounded');
    const before = room().startAudioCalls;
    await s.actions.resumeLocal();
    expect(room().startAudioCalls).toBe(before + 1);
    expect(s.store.get().status).toBe('live');
    s.dispose();
  });

  it('leave no reconecta', async () => {
    const s = await live();
    await s.actions.leave();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.tokenCalls).toHaveLength(1);
  });
});

describe('reloj', () => {
  it('se queda con la muestra de menor RTT', async () => {
    let now = 1000;
    const rtts = [80, 20, 50, 200, 30];
    let i = 0;
    const rpc = {
      performRpc: async () => {
        const rtt = rtts[i++] ?? 0;
        now += rtt / 2;
        const workerNowMs = now + 5000; // el worker va 5 s por delante
        now += rtt / 2;
        return JSON.stringify({ workerNowMs });
      },
    };
    const s = await measureOffset(rpc, () => now);
    expect(s?.rttMs).toBe(20);
    expect(s?.offsetMs).toBeCloseTo(5000);
  });

  it('sin respuesta → null', async () => {
    expect(await measureOffset({ performRpc: async () => Promise.reject(new Error('x')) })).toBeNull();
  });
});

describe('guía: reconexión', () => {
  it('corte → reconnecting → token nuevo, vuelve a publicar el micro', async () => {
    const rooms: FakeRoom[] = [];
    class GuideApi extends FakeApi {
      tokens = 0;
      override async startSession() {
        return { state: 'live' as const, guide: creds('guide_u1') };
      }
      override async guideToken() {
        this.tokens += 1;
        return creds('guide_u1');
      }
    }
    const api = new GuideApi();
    const mic = { mediaStreamTrack: {}, mute: async () => {}, unmute: async () => {}, stop: () => {} };
    const g = new LiveKitGuideBroadcast({
      sessionId: 'oviedo000001',
      deps: {
        api,
        audio: new FakeAudio(),
        wakeLock: new FakeWakeLock(),
        createRoom: () => {
          const r = new FakeRoom();
          rooms.push(r);
          return r as unknown as Room;
        },
        createMic: async () => mic as unknown as LocalAudioTrack,
        createMeter: () => ({ readDbfs: () => -20, stop: () => {} }),
      },
    });
    const p = g.actions.runPreflight();
    await vi.advanceTimersByTimeAsync(400);
    rooms[0]?.sendData(status());
    await vi.advanceTimersByTimeAsync(100);
    await p;
    await g.actions.goLive();
    drop(rooms[0] as FakeRoom);
    expect(g.store.get().status).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(600);
    expect(api.tokens).toBe(1);
    expect(rooms).toHaveLength(2);
    expect(rooms[1]?.localParticipant.tracks).toHaveLength(1);
    expect(g.store.get().status).toBe('live');
    g.dispose();
  });
});
