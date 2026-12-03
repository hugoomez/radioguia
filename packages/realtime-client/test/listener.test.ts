// Máquina de estados del oyente LiveKit con un Room falso (plan A09).
import { ApiError, decodeMessage } from '@radioguia/contracts';
import type { Room } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_AFTER_MS, LiveKitListenerSession, RECOVER_AFTER_MS } from '../src/livekit/listener';
import { caption, FakeApi, FakeAudio, FakeRoom, FakeWakeLock, flush, joinInfo, status } from './fakes';

let room: FakeRoom;
let api: FakeApi;
let audio: FakeAudio;
let wake: FakeWakeLock;

function make(initialLang: 'en' | 'es' | 'de' | 'fr' = 'en', over: { supported?: boolean; now?: () => number } = {}) {
  return new LiveKitListenerSession({
    joinCode: 'oviedo',
    initialLang,
    deps: {
      api,
      audio,
      wakeLock: wake,
      createRoom: () => room as unknown as Room,
      anonId: () => 'abcdefghijklmnop',
      isSupported: () => over.supported ?? true,
      now: over.now ?? (() => Date.now()),
    },
  });
}

async function started(lang: 'en' | 'es' | 'de' | 'fr' = 'en') {
  const s = make(lang);
  await s.init();
  room.addParticipant('guide_u1', ['guide-mic']);
  room.addParticipant('translator', ['tr-en', 'tr-fr', 'tr-de']);
  await s.actions.start();
  return s;
}

beforeEach(() => {
  room = new FakeRoom();
  api = new FakeApi();
  audio = new FakeAudio();
  wake = new FakeWakeLock();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('LiveKitListenerSession: estados iniciales', () => {
  it('sin WebRTC → unsupported', async () => {
    const s = make('en', { supported: false });
    await s.init();
    expect(s.store.get().status).toBe('unsupported');
  });

  it('código inexistente → not_found', async () => {
    api.info = new ApiError('NOT_FOUND', 'no', 404);
    const s = make();
    await s.init();
    expect(s.store.get().status).toBe('not_found');
  });

  it('scheduled reintenta cada 5 s hasta que empieza', async () => {
    vi.useFakeTimers();
    api.info = joinInfo('scheduled');
    const s = make();
    await s.init();
    expect(s.store.get().status).toBe('scheduled');
    api.info = joinInfo('live');
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.joinCalls).toBe(2);
    expect(s.store.get().status).toBe('ready');
    s.dispose();
  });

  it('ended → ended; un idioma que no tiene la visita pasa al primero de los traducidos', async () => {
    api.info = joinInfo('ended');
    const s = make('fr');
    await s.init();
    expect(s.store.get().status).toBe('ended');
    api.info = { ...joinInfo('live'), langs: ['es', 'de'] };
    const t = make('fr');
    await t.init();
    expect(t.store.get()).toMatchObject({ status: 'ready', lang: 'de' });
  });

  it('SESSION_FULL al pedir token → full', async () => {
    api.tokenError = new ApiError('SESSION_FULL', 'llena', 409);
    const s = make();
    await s.init();
    await s.actions.start();
    expect(s.store.get().status).toBe('full');
  });
});

describe('LiveKitListenerSession: conexión y suscripción', () => {
  it('start desbloquea audio, conecta sin autoSubscribe y pide wake lock', async () => {
    const s = await started('en');
    expect(audio.unlocks).toBe(1);
    expect(room.connectCalls[0]?.opts).toEqual({ autoSubscribe: false });
    expect(api.tokenCalls[0]).toEqual({ code: 'oviedo', anonId: 'abcdefghijklmnop', lang: 'en' });
    expect(room.startAudioCalls).toBeGreaterThan(0);
    expect(wake.requests).toBe(1);
    expect(s.store.get().wakeLock).toBe('active');
  });

  it('solo se suscribe a tr-{lang} del traductor (no a otros idiomas ni a guide-mic)', async () => {
    await started('en');
    expect(room.pub('translator', 'tr-en')?.isSubscribed).toBe(true);
    expect(room.pub('translator', 'tr-fr')?.isSubscribed).toBe(false);
    expect(room.pub('guide_u1', 'guide-mic')?.isSubscribed).toBe(false);
    expect(audio.attached.main).toBe('tr-en');
  });

  it('pistas publicadas después de conectar también se suscriben', async () => {
    const s = make('fr');
    await s.init();
    await s.actions.start();
    room.addParticipant('translator', ['tr-en', 'tr-fr']);
    expect(room.pub('translator', 'tr-fr')?.isSubscribed).toBe(true);
    expect(room.pub('translator', 'tr-en')?.isSubscribed).toBe(false);
  });

  it("lang = 'es' escucha guide-mic", async () => {
    await started('es');
    expect(room.pub('guide_u1', 'guide-mic')?.isSubscribed).toBe(true);
    expect(room.pub('translator', 'tr-en')?.isSubscribed).toBe(false);
    expect(audio.attached.main).toBe('guide-mic');
  });

  it('setLang cambia la suscripción sin reconectar y actualiza el atributo lang', async () => {
    const s = await started('en');
    await s.actions.setLang('de');
    expect(room.pub('translator', 'tr-en')?.isSubscribed).toBe(false);
    expect(room.pub('translator', 'tr-de')?.isSubscribed).toBe(true);
    expect(room.localParticipant.attributes.at(-1)).toEqual({ lang: 'de' });
    expect(room.connectCalls).toHaveLength(1);
    expect(s.store.get().lang).toBe('de');
  });
});

describe('LiveKitListenerSession: datos y estados derivados', () => {
  it('waiting_guide hasta que el guía publica; luego live; subtítulos del idioma actual', async () => {
    const s = await started('en');
    expect(s.store.get().status).toBe('waiting_guide');
    room.sendData(status({ guide: { connected: true, micPublished: false, speaking: false } }));
    expect(s.store.get().status).toBe('waiting_guide');
    room.sendData(status());
    expect(s.store.get()).toMatchObject({ status: 'live', lagMs: 1800 });
    room.sendData(caption('en', 0, 'partial', 'Welcome'));
    room.sendData(caption('fr', 0, 'final', 'Bienvenue.'));
    expect(s.store.get().current?.text).toBe('Welcome');
    room.sendData(caption('en', 0, 'final', 'Welcome.'));
    expect(s.store.get().history.map((l) => l.text)).toEqual(['Welcome.']);
    await s.actions.setLang('fr');
    expect(s.store.get().history.map((l) => l.text)).toEqual(['Bienvenue.']);
    room.emit('dataReceived', new TextEncoder().encode('basura'));
    expect(s.store.get().history).toHaveLength(1);
  });

  it('paused, captions_only y degraded salen del status', async () => {
    const s = await started('en');
    room.sendData(status({ state: 'paused' }));
    expect(s.store.get().status).toBe('paused');
    room.sendData(status({}, { en: 'captions_only' }));
    expect(s.store.get().status).toBe('captions_only');
    room.sendData(status({}, { en: 'degraded' }));
    expect(s.store.get().status).toBe('degraded');
  });

  it('ended en el status → ended y se desconecta', async () => {
    const s = await started('en');
    room.sendData(status({ state: 'ended' }));
    expect(s.store.get().status).toBe('ended');
    expect(room.disconnectCalls).toBe(1);
  });

  it('audio_blocked si el navegador no deja reproducir; resumeLocal llama a startAudio', async () => {
    const s = await started('en');
    room.sendData(status());
    room.canPlaybackAudio = false;
    room.emit('audioPlaybackChanged', false);
    expect(s.store.get().status).toBe('audio_blocked');
    const before = room.startAudioCalls;
    await s.actions.resumeLocal();
    expect(room.startAudioCalls).toBe(before + 1);
    expect(s.store.get().status).toBe('live');
  });
});

describe('LiveKitListenerSession: voz original', () => {
  it('modo degraded → usingOriginal y suscribe guide-mic al 100 %', async () => {
    const s = await started('en');
    room.sendData(status({}, { en: 'degraded' }));
    await s.fallbackTick();
    expect(s.store.get().audio.usingOriginal).toBe(true);
    expect(room.pub('guide_u1', 'guide-mic')?.isSubscribed).toBe(true);
    expect(audio.volumes).toEqual({ main: 0, orig: 0.8 });
  });

  it('5 s hablando sin audio traducido → original; 2 s de audio traducido → vuelve', async () => {
    const s = await started('en');
    room.sendData(status({ guide: { connected: true, micPublished: true, speaking: true } }));
    for (let t = 0; t < FALLBACK_AFTER_MS - 500; t += 500) await s.fallbackTick(500);
    expect(s.store.get().audio.usingOriginal).toBe(false);
    await s.fallbackTick(500);
    expect(s.store.get().audio.usingOriginal).toBe(true);
    audio.energy.main = true;
    for (let t = 0; t < RECOVER_AFTER_MS - 500; t += 500) await s.fallbackTick(500);
    expect(s.store.get().audio.usingOriginal).toBe(true);
    await s.fallbackTick(500);
    expect(s.store.get().audio.usingOriginal).toBe(false);
    expect(room.pub('guide_u1', 'guide-mic')?.isSubscribed).toBe(false);
  });

  it('si llegan subtítulos de su idioma no pasa al original aunque no se mida el sonido (Android)', async () => {
    const s = await started('en');
    room.sendData(status({ guide: { connected: true, micPublished: true, speaking: true } }));
    audio.energy.main = false;
    for (let t = 0; t < FALLBACK_AFTER_MS * 3; t += 500) {
      if (t % 2000 === 0) room.sendData(caption('en', t, 'partial', 'The cathedral'));
      await s.fallbackTick(500);
    }
    expect(s.store.get().audio.usingOriginal).toBe(false);
  });

  it('setOriginalBackground suscribe guide-mic al 15 %', async () => {
    const s = await started('en');
    s.actions.setVolume(1);
    s.actions.setOriginalBackground(true);
    expect(room.pub('guide_u1', 'guide-mic')?.isSubscribed).toBe(true);
    expect(audio.volumes.main).toBe(1);
    expect(audio.volumes.orig).toBeCloseTo(0.15);
  });
});

describe('LiveKitListenerSession: flag y salida', () => {
  it('flag publica un FlagEvent al traductor, como mucho 1 cada 5 s', async () => {
    let now = 100_000;
    const s = make('en', { now: () => now });
    await s.init();
    room.addParticipant('translator', ['tr-en']);
    await s.actions.start();
    room.sendData(caption('en', 4, 'final', 'Hello.'));
    s.actions.flag('wrong_name');
    s.actions.flag('wrong_name');
    expect(room.localParticipant.published).toHaveLength(1);
    const sent = room.localParticipant.published[0];
    expect(decodeMessage(sent?.data as Uint8Array)).toEqual({
      v: 1,
      type: 'flag',
      lang: 'en',
      seq: 4,
      reason: 'wrong_name',
    });
    expect(sent?.opts).toMatchObject({ topic: 'rg.flag.v1', destinationIdentities: ['translator'], reliable: true });
    now += 5000;
    s.actions.flag('not_understood');
    expect(room.localParticipant.published).toHaveLength(2);
  });

  it('pauseLocal silencia; leave desconecta y deja la pantalla en ready', async () => {
    const s = await started('en');
    s.actions.pauseLocal();
    expect(audio.paused).toBe(true);
    expect(s.store.get().audio.playing).toBe(false);
    await s.actions.leave();
    await flush();
    expect(room.disconnectCalls).toBe(1);
    expect(s.store.get().status).toBe('ready');
  });
});
