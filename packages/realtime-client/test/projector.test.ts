// Proyector LiveKit con Room falso y replay sin red (plan A11).
import { ApiError, type SessionSummary, type Timeline } from '@radioguia/contracts';
import type { Room } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveKitProjectorFeed } from '../src/livekit/projector';
import { ReplayPlayer } from '../src/replay/replay-player';
import { caption, creds, FakeApi, FakeRoom, joinInfo, SID, status } from './fakes';

class ProjectorApi extends FakeApi {
  summary: SessionSummary | ApiError = new ApiError('UNAUTHORIZED', 'no', 401);
  override async projectorToken() {
    return creds('projector_abc');
  }
  override async sessionSummary(): Promise<SessionSummary> {
    if (this.summary instanceof ApiError) throw this.summary;
    return this.summary;
  }
}

const TIMELINE: Timeline = {
  v: 1,
  name: 'test',
  durationMs: 3000,
  langs: ['es', 'en'],
  recordedAt: '2026-11-29T10:00:00Z',
  source: 'handwritten',
  audio: { en: 'en.wav' },
  entries: [
    { atMs: 0, message: status({ guide: { connected: true, micPublished: true, speaking: true } }) },
    { atMs: 500, message: caption('es', 0, 'final', 'Bienvenidos.') },
    { atMs: 1000, message: caption('en', 0, 'final', 'Welcome.') },
    { atMs: 2500, message: status({ state: 'ended' }) },
  ],
};

let room: FakeRoom;
let api: ProjectorApi;

function make(
  replay = new ReplayPlayer({
    bundledTimeline: async () => TIMELINE,
    fetch: (async () => new Response(null, { status: 404 })) as typeof fetch,
  }),
) {
  return new LiveKitProjectorFeed({
    sessionId: SID,
    projectorKey: 'clave',
    deps: { api, createRoom: () => room as unknown as Room, replay, origin: () => 'https://rg.test' },
  });
}

beforeEach(() => {
  room = new FakeRoom();
  api = new ProjectorApi();
});
afterEach(() => vi.useRealTimers());

describe('LiveKitProjectorFeed', () => {
  it('portada: título, código, URL y carriles es + idiomas destino; waiting hasta que el guía habla', async () => {
    const p = make();
    await p.init();
    const s = p.store.get();
    expect(s).toMatchObject({
      status: 'waiting',
      tourTitle: 'Catedral',
      joinCode: 'OVIEDO',
      joinUrl: 'https://rg.test/l/OVIEDO',
    });
    expect(s.lanes.map((l) => l.lang)).toEqual(['es', 'en', 'fr', 'de']);
    expect(room.connectCalls[0]?.opts).toEqual({ autoSubscribe: false });
    room.sendData(status());
    expect(p.store.get().status).toBe('waiting');
    room.sendData(status({ guide: { connected: true, micPublished: true, speaking: true }, sourceListeners: 2 }));
    expect(p.store.get().status).toBe('live');
    expect(p.store.get().listenersTotal).toBe(5);
    expect(p.store.get().lanes.find((l) => l.lang === 'en')?.status?.lagMs).toBe(1800);
    room.sendData(status());
    expect(p.store.get().status).toBe('live');
    p.dispose();
  });

  it('cuatro carriles con datos', async () => {
    const p = make();
    await p.init();
    for (const lang of ['es', 'en', 'fr', 'de'] as const) room.sendData(caption(lang, 0, 'final', `${lang}!`));
    room.sendData(caption('en', 1, 'partial', 'This is'));
    const lanes = p.store.get().lanes;
    expect(lanes.map((l) => l.history.length)).toEqual([1, 1, 1, 1]);
    expect(lanes.find((l) => l.lang === 'en')?.current?.text).toBe('This is');
    p.dispose();
  });

  it('clave errónea → error', async () => {
    api.info = new ApiError('FORBIDDEN', 'Clave de proyector no válida', 403);
    const p = make();
    await p.init();
    expect(p.store.get()).toMatchObject({ status: 'error', error: { code: 'FORBIDDEN' } });
  });

  it('ended → summary; sin sesión de guía (401) se construye desde el último status', async () => {
    const p = make();
    await p.init();
    room.sendData(status({ elapsedSec: 300, costUsd: 0.42 }));
    room.sendData(status({ state: 'ended', elapsedSec: 301, costUsd: 0.42 }));
    await vi.waitFor(() => expect(p.store.get().status).toBe('summary'));
    expect(p.store.get().summary).toMatchObject({ durationSec: 301, costUsd: 0.42, tourTitle: 'Catedral' });
    expect(room.disconnectCalls).toBe(1);
  });

  it('sesión terminada al abrir → summary del API si hay sesión de guía', async () => {
    api.info = joinInfo('ended');
    api.summary = {
      ...(await import('../src/livekit/projector')).summaryFromStatus(null, 'Catedral', SID),
      costUsd: 1.5,
    };
    const p = make();
    await p.init();
    expect(p.store.get().status).toBe('summary');
    expect(p.store.get().summary?.costUsd).toBe(1.5);
    expect(room.connectCalls).toHaveLength(0);
  });

  it('replay: desconecta la sala, reproduce la línea de tiempo y acaba en summary; stopReplay vuelve a conectar', async () => {
    vi.useFakeTimers();
    const p = make();
    await p.init();
    p.actions.startReplay();
    await vi.advanceTimersByTimeAsync(10);
    expect(p.store.get().status).toBe('replay');
    expect(room.disconnectCalls).toBe(1);
    // Los datos de la sala ya no cuentan durante el replay.
    room.sendData(caption('en', 9, 'final', 'en directo'));
    await vi.advanceTimersByTimeAsync(1100);
    expect(
      p.store
        .get()
        .lanes.find((l) => l.lang === 'en')
        ?.history.map((l) => l.text),
    ).toEqual(['Welcome.']);
    await vi.advanceTimersByTimeAsync(2000);
    expect(p.store.get().status).toBe('summary');

    p.actions.startReplay();
    await vi.advanceTimersByTimeAsync(10);
    p.actions.stopReplay();
    await vi.advanceTimersByTimeAsync(10);
    expect(room.connectCalls).toHaveLength(2);
    expect(p.store.get().status).toBe('waiting');
    p.dispose();
  });
});

describe('ReplayPlayer', () => {
  it('preload descarga timeline y WAV a memoria; play no vuelve a usar la red', async () => {
    const calls: string[] = [];
    let online = true;
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      if (!online) throw new TypeError('offline');
      if (url.endsWith('timeline.json')) return Response.json({ ...TIMELINE, source: 'recorded' });
      return new Response(new Blob([new Uint8Array([1, 2, 3])]));
    }) as unknown as typeof fetch;
    const played: string[] = [];
    const r = new ReplayPlayer({
      fetch: fetchImpl,
      createObjectURL: () => 'blob:en',
      revokeObjectURL: () => {},
      createAudio: (src) => ({ play: async () => void played.push(src), pause: () => {}, currentTime: 0 }),
    });
    const src = await r.preload();
    expect(src.origin).toBe('recorded');
    expect(calls).toEqual(['/api/v1/replay/timeline.json', '/api/v1/replay/en.wav']);
    online = false;
    const got: string[] = [];
    await r.play({ sessionId: SID, onMessage: (m) => void got.push(m.type) });
    expect(played).toEqual(['blob:en']);
    expect(calls).toHaveLength(2);
    r.stop();
  });

  it('sin grabación (404) usa la línea de tiempo incluida', async () => {
    const r = new ReplayPlayer({
      fetch: (async () => new Response(null, { status: 404 })) as typeof fetch,
      bundledTimeline: async () => TIMELINE,
    });
    expect((await r.preload()).origin).toBe('bundled');
  });
});
