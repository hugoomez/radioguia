// Consola del guía LiveKit con un Room falso (plan A10).
import { ApiError, type CaptionEvent, decodeMessage } from '@radioguia/contracts';
import type { LocalAudioTrack, Room } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { END_WAIT_MS, LiveKitGuideBroadcast, WORKER_LIVE_TIMEOUT_MS, WORKER_SILENCE_MS } from '../src/livekit/guide';
import { MIC_PUBLISH } from '../src/livekit/mic';
import { caption, creds, FakeApi, FakeAudio, FakeRoom, FakeWakeLock, SID, status } from './fakes';

class GuideApi extends FakeApi {
  starts = 0;
  ends = 0;
  startError: ApiError | null = null;
  override async startSession() {
    this.starts += 1;
    if (this.startError) throw this.startError;
    return { state: 'live' as const, guide: creds('guide_u1') };
  }
  override async guideToken() {
    return creds('guide_u1');
  }
  override async endSession() {
    this.ends += 1;
  }
}

let room: FakeRoom;
let api: GuideApi;
let audio: FakeAudio;
let db: number;
let micError: Error | null;
let mic: {
  mediaStreamTrack: object;
  muted: boolean;
  stopped: boolean;
  mute(): Promise<void>;
  unmute(): Promise<void>;
  stop(): void;
};

function make() {
  return new LiveKitGuideBroadcast({
    sessionId: SID,
    deps: {
      api,
      audio,
      wakeLock: new FakeWakeLock(),
      createRoom: () => room as unknown as Room,
      createMic: async () => {
        if (micError) throw micError;
        return mic as unknown as LocalAudioTrack;
      },
      createMeter: () => ({ readDbfs: () => db, stop: () => {} }),
      now: () => Date.now(),
    },
  });
}

/** Preflight completo: el traductor manda `status` live al poco de conectar. */
async function ready() {
  const g = make();
  const p = g.actions.runPreflight();
  await vi.advanceTimersByTimeAsync(400);
  room.addParticipant('translator', ['tr-en', 'tr-fr']);
  room.sendData(status());
  await vi.advanceTimersByTimeAsync(100);
  await p;
  return g;
}

beforeEach(() => {
  vi.useFakeTimers();
  room = new FakeRoom();
  api = new GuideApi();
  audio = new FakeAudio();
  db = -20;
  micError = null;
  mic = {
    mediaStreamTrack: {},
    muted: false,
    stopped: false,
    async mute() {
      this.muted = true;
    },
    async unmute() {
      this.muted = false;
    },
    stop() {
      this.stopped = true;
    },
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('preflight', () => {
  it('todo en verde → ready; abre la sesión y conecta con el token del guía', async () => {
    const g = await ready();
    const st = g.store.get();
    expect(st.status).toBe('ready');
    expect(st.checks.map((c) => [c.id, c.state])).toEqual([
      ['mic_permission', 'ok'],
      ['mic_level', 'ok'],
      ['livekit', 'ok'],
      ['worker', 'ok'],
      ['wake_lock', 'ok'],
    ]);
    expect(api.starts).toBe(1);
    expect(room.connectCalls[0]?.token).toBe('tok');
    g.dispose();
  });

  it('micrófono denegado → error con mic_permission fail', async () => {
    micError = Object.assign(new Error('no'), { name: 'NotAllowedError' });
    const g = make();
    await g.actions.runPreflight();
    expect(g.store.get().status).toBe('error');
    expect(g.store.get().checks[0]).toEqual({
      id: 'mic_permission',
      state: 'fail',
      detail: 'Permiso de micrófono denegado',
    });
  });

  it('el worker no manda status en 8 s → worker fail', async () => {
    const g = make();
    const p = g.actions.runPreflight();
    await vi.advanceTimersByTimeAsync(WORKER_LIVE_TIMEOUT_MS + 100);
    await p;
    expect(g.store.get().status).toBe('error');
    expect(g.store.get().checks.find((c) => c.id === 'worker')?.state).toBe('fail');
    g.dispose();
  });

  it('start devuelve 503 → livekit fail', async () => {
    api.startError = new ApiError('WORKER_UNAVAILABLE', 'El servicio de traducción no responde', 503);
    const g = make();
    const p = g.actions.runPreflight();
    await vi.advanceTimersByTimeAsync(500);
    await p;
    expect(g.store.get().checks.find((c) => c.id === 'livekit')).toMatchObject({ state: 'fail' });
    g.dispose();
  });

  it('micro en silencio 10 s → mic_level fail', async () => {
    db = Number.NEGATIVE_INFINITY;
    const g = make();
    const p = g.actions.runPreflight();
    await vi.advanceTimersByTimeAsync(300);
    room.sendData(status());
    await vi.advanceTimersByTimeAsync(10_500);
    await p;
    expect(g.store.get().checks.find((c) => c.id === 'mic_level')?.state).toBe('fail');
    g.dispose();
  });
});

describe('emisión', () => {
  it('goLive publica guide-mic con las opciones de §6.6; mute, pause y paused', async () => {
    const g = await ready();
    await g.actions.goLive();
    expect(room.localParticipant.tracks).toHaveLength(1);
    expect(room.localParticipant.tracks[0]?.opts).toEqual(MIC_PUBLISH);
    expect(MIC_PUBLISH).toMatchObject({ name: 'guide-mic', dtx: true, red: true });
    expect(g.store.get().status).toBe('live');

    g.actions.setMuted(true);
    expect(mic.muted).toBe(true);
    expect(g.store.get().status).toBe('mic_muted');
    g.actions.setMuted(false);

    g.actions.pause();
    const sent = room.localParticipant.published.at(-1);
    expect(decodeMessage(sent?.data as Uint8Array)).toMatchObject({ type: 'control', action: 'pause' });
    expect(sent?.opts).toMatchObject({ topic: 'rg.control.v1', destinationIdentities: ['translator'] });
    room.sendData(status({ state: 'paused' }));
    expect(g.store.get().status).toBe('paused');
    g.actions.resume();
    room.sendData(status());
    expect(g.store.get().status).toBe('live');
    g.dispose();
  });

  it('subtítulo en español → sourceCaption; elapsedSec del status', async () => {
    const g = await ready();
    room.sendData(caption('es', 0, 'partial', 'Bienvenidos') as CaptionEvent);
    room.sendData(caption('en', 0, 'partial', 'Welcome') as CaptionEvent);
    room.sendData(status({ elapsedSec: 42 }));
    expect(g.store.get().sourceCaption?.text).toBe('Bienvenidos');
    expect(g.store.get().elapsedSec).toBe(42);
    g.dispose();
  });

  it('speaking con más de −45 dBFS durante 200 ms; micLevel en 0..1', async () => {
    const g = await ready();
    db = -30;
    for (let i = 0; i < 7; i++) g.meterTick(33);
    expect(g.store.get().speaking).toBe(true);
    expect(g.store.get().micLevel).toBeCloseTo(0.5);
    db = -70;
    for (let i = 0; i < 13; i++) g.meterTick(33);
    expect(g.store.get().speaking).toBe(false);
    g.dispose();
  });

  it('monitor(fr) suscribe solo tr-fr; monitor(null) lo quita', async () => {
    const g = await ready();
    g.actions.monitor('fr');
    expect(room.pub('translator', 'tr-fr')?.isSubscribed).toBe(true);
    expect(room.pub('translator', 'tr-en')?.isSubscribed).toBe(false);
    expect(audio.attached.main).toBe('tr-fr');
    g.actions.monitor(null);
    expect(room.pub('translator', 'tr-fr')?.isSubscribed).toBe(false);
    g.dispose();
  });
});

describe('vigilante del worker', () => {
  it('10 s sin status → worker_down y start cada 10 s hasta que vuelve', async () => {
    const g = await ready();
    await g.actions.goLive();
    const starts = api.starts;
    await vi.advanceTimersByTimeAsync(WORKER_SILENCE_MS + 1000);
    expect(g.store.get().status).toBe('worker_down');
    expect(api.starts).toBe(starts + 1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.starts).toBe(starts + 2);
    room.sendData(status());
    expect(g.store.get().status).toBe('live');
    g.dispose();
  });
});

describe('fin', () => {
  it('end → ending, llama a la API y pasa a ended al llegar el status ended', async () => {
    const g = await ready();
    await g.actions.goLive();
    const p = g.actions.end();
    expect(g.store.get().status).toBe('ending');
    await vi.advanceTimersByTimeAsync(200);
    room.sendData(status({ state: 'ended' }));
    await p;
    expect(api.ends).toBe(1);
    expect(g.store.get().status).toBe('ended');
    expect(mic.stopped).toBe(true);
    expect(room.disconnectCalls).toBe(1);
  });

  it('si no llega ended, a los 6 s se corta igualmente', async () => {
    const g = await ready();
    await g.actions.goLive();
    const p = g.actions.end();
    await vi.advanceTimersByTimeAsync(END_WAIT_MS + 100);
    await p;
    expect(g.store.get().status).toBe('ended');
  });
});
