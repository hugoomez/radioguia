// Un oyente simulado (plan A15): token por la API PÚBLICA (como un móvil), se une, se suscribe a su pista y mide.
import { randomBytes } from 'node:crypto';
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import { decodeMessage, IDENTITY, PingResponseSchema, RPC, type TargetLang, TRACK } from '@radioguia/contracts';
import type { BotResult } from './stats';

const ANON = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const newAnonId = () => Array.from(randomBytes(16), (b) => ANON[b % ANON.length]).join('');

/** Hueco: más de 200 ms sin tramas con energía mientras la pista estaba sonando. */
export const GAP_MS = 200;
/** RMS mínimo (int16) para considerar que una trama "suena". */
export const ENERGY_RMS = 200;

export function rms(samples: Int16Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] ?? 0;
    sum += s * s;
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

/** Margen en los bordes de cada segmento (la estimación `plannedStartMs` y la red no son exactas). */
export const SEGMENT_EDGE_MS = 250;

/**
 * Detector de huecos: un silencio > GAP_MS entre tramas con energía solo cuenta si cae DENTRO de un segmento de
 * audio anunciado por el worker (`caption.audio`: `plannedStartMs` + `durationMs`, ya en el reloj local). Las
 * pausas entre segmentos son silencio normal, no cortes. Los segmentos se encadenan como en el worker (uno empieza
 * cuando acaba el anterior). Sin segmentos anunciados (p. ej. `guide-mic`) no cuenta nada. Puro y testeable.
 */
export class GapDetector {
  gaps = 0;
  private lastEnergyAt: number | null = null;
  private windows: [number, number][] = [];

  segment(startMs: number, durationMs: number) {
    const prevEnd = this.windows.at(-1)?.[1] ?? Number.NEGATIVE_INFINITY;
    const s = Math.max(startMs, prevEnd);
    this.windows.push([s, s + durationMs]);
    if (this.windows.length > 200) this.windows.splice(0, this.windows.length - 200);
  }

  frame(atMs: number, energetic: boolean) {
    if (!energetic) return;
    if (this.lastEnergyAt !== null && atMs - this.lastEnergyAt > GAP_MS) {
      const from = this.lastEnergyAt;
      const inside = this.windows.some(([s, e]) => {
        const overlap = Math.min(atMs, e - SEGMENT_EDGE_MS) - Math.max(from, s + SEGMENT_EDGE_MS);
        return overlap > GAP_MS;
      });
      if (inside) this.gaps += 1;
    }
    this.lastEnergyAt = atMs;
  }

  /** Tras una reconexión: el silencio del corte ya se mide como recuperación, no como hueco. */
  reset() {
    this.lastEnergyAt = null;
  }
}

/** Una recuperación pendiente al terminar la prueba solo es "bot perdido" si lleva más de esto sin resolverse. */
export const RECOVERY_GRACE_MS = 10_000;

export interface BotOptions {
  api: string;
  code: string;
  lang: string;
  id: string;
}

export class ListenerBot {
  readonly result: BotResult;
  private room: Room | null = null;
  private readonly anonId = newAnonId();
  private offsetMs = 0;
  private connectedAt = 0;
  private stopping = false;
  private readonly gaps = new GapDetector();
  private activeSince = 0;

  constructor(private readonly opts: BotOptions) {
    this.result = {
      id: opts.id,
      lang: opts.lang,
      joined: false,
      joinError: null,
      joinMs: null,
      firstAudioMs: null,
      gaps: 0,
      activeMinutes: 0,
      finals: 0,
      captionDelaysMs: [],
      reconnections: 0,
      recoveriesMs: [],
      lostAfterChaos: false,
      peakConnected: false,
    };
  }

  get connected(): boolean {
    return this.room !== null;
  }

  get identity(): string {
    return IDENTITY.listener(this.anonId);
  }

  private async token(): Promise<{ serverUrl: string; token: string }> {
    const res = await fetch(`${this.opts.api}/api/v1/join/${this.opts.code}/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        // Cada bot "es" un móvil distinto: no comparte el rate limit por IP.
        'x-forwarded-for': `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
        // En la nube x-forwarded-for lo pone Vercel: la clave de prueba de carga evita el límite por IP.
        ...(process.env.LOADTEST_BYPASS_KEY && { 'x-loadtest-key': process.env.LOADTEST_BYPASS_KEY }),
      },
      body: JSON.stringify({ anonId: this.anonId, lang: this.opts.lang }),
    });
    if (!res.ok) throw new Error(`token ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as { serverUrl: string; token: string };
  }

  /** Se une (o vuelve a unirse). Devuelve false si no pudo. */
  async join(): Promise<boolean> {
    const t0 = Date.now();
    try {
      const creds = await this.token();
      const room = new Room();
      room.on(RoomEvent.TrackPublished, (pub) => this.maybeSubscribe(pub));
      room.on(RoomEvent.TrackSubscribed, (track, pub) => void this.consume(track, pub));
      room.on(RoomEvent.DataReceived, (payload) => this.onData(payload));
      room.on(RoomEvent.Disconnected, () => this.onDisconnected());
      await room.connect(creds.serverUrl, creds.token, { autoSubscribe: false, dynacast: false });
      this.room = room;
      this.connectedAt = Date.now();
      this.activeSince = this.connectedAt;
      for (const p of room.remoteParticipants.values())
        for (const pub of p.trackPublications.values()) this.maybeSubscribe(pub);
      if (!this.result.joined) {
        this.result.joined = true;
        this.result.joinMs = this.connectedAt - t0;
      }
      this.gaps.reset();
      // Sin audio que esperar (su pista no ha sonado nunca, p. ej. `guide-mic` sin guía real): volver a entrar ya
      // es recuperarse.
      if (this.result.firstAudioMs === null && this.pendingRecoveryFrom !== null) this.markRecovered(Date.now());
      void this.syncClock();
      return true;
    } catch (err) {
      if (!this.result.joined) this.result.joinError = (err as Error).message;
      return false;
    }
  }

  private wantedTrack(): string {
    return this.opts.lang === 'es' ? TRACK.guideMic : TRACK.translated(this.opts.lang as TargetLang);
  }

  private maybeSubscribe(pub: RemoteTrackPublication) {
    if (pub.name === this.wantedTrack()) pub.setSubscribed(true);
  }

  private async consume(track: RemoteTrack, pub: RemoteTrackPublication) {
    if (track.kind !== TrackKind.KIND_AUDIO || pub.name !== this.wantedTrack()) return;
    const stream = new AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 20 });
    const reader = stream.getReader();
    const room = this.room;
    while (room && this.room === room && !this.stopping) {
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
      if (done || !value) break;
      const now = Date.now();
      const energetic = rms(value.data) > ENERGY_RMS;
      this.gaps.frame(now, energetic);
      if (energetic) {
        if (this.result.firstAudioMs === null) this.result.firstAudioMs = now - this.connectedAt;
        if (this.pendingRecoveryFrom !== null) this.markRecovered(now);
      }
    }
    reader.releaseLock();
  }

  private onData(payload: Uint8Array) {
    const msg = decodeMessage(payload);
    if (msg?.type !== 'caption' || msg.kind !== 'final' || msg.lang !== this.opts.lang) return;
    this.result.finals += 1;
    if (msg.audio && !msg.audio.skipped)
      this.gaps.segment(msg.audio.plannedStartMs - this.offsetMs, msg.audio.durationMs);
    const delay = Date.now() - (msg.emittedAtMs - this.offsetMs);
    if (delay >= 0 && delay < 60_000) this.result.captionDelaysMs.push(delay);
  }

  private async syncClock() {
    const room = this.room;
    if (!room?.localParticipant) return;
    let best: { rtt: number; offset: number } | null = null;
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      try {
        const raw = await room.localParticipant.performRpc({
          destinationIdentity: IDENTITY.translator,
          method: RPC.ping,
          payload: '{}',
          responseTimeout: 2000,
        });
        const t1 = Date.now();
        const p = PingResponseSchema.safeParse(JSON.parse(raw));
        if (!p.success) continue;
        const rtt = t1 - t0;
        const offset = p.data.workerNowMs - (t0 + rtt / 2);
        if (!best || rtt < best.rtt) best = { rtt, offset };
      } catch {
        // sin ping: offset 0
      }
    }
    if (best) this.offsetMs = best.offset;
  }

  private pendingRecoveryFrom: number | null = null;

  /** Desconexión no provocada por el bot (servidor, red): cuenta como reconexión y vuelve a entrar. */
  private onDisconnected() {
    if (this.stopping || this.room === null) return;
    this.closeActive();
    this.room = null;
    this.result.reconnections += 1;
    this.pendingRecoveryFrom = Date.now();
    void this.rejoin();
  }

  private async rejoin(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      if (this.stopping) return;
      if (await this.join()) return;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
    this.result.lostAfterChaos = true;
  }

  private markRecovered(now: number) {
    if (this.pendingRecoveryFrom !== null) this.result.recoveriesMs.push(now - this.pendingRecoveryFrom);
    this.pendingRecoveryFrom = null;
  }

  private closeActive() {
    if (this.activeSince) this.result.activeMinutes += (Date.now() - this.activeSince) / 60_000;
    this.activeSince = 0;
  }

  /** Caos: corte abrupto y vuelta a entrar en cuanto se pueda; mide hasta la primera trama con energía. */
  async chaosCycle(remove?: (identity: string) => Promise<void>): Promise<void> {
    const from = Date.now();
    this.pendingRecoveryFrom = from;
    this.result.reconnections += 1;
    const room = this.room;
    this.closeActive();
    this.room = null;
    this.stopping = true;
    if (remove) await remove(this.identity).catch(() => undefined);
    await room?.disconnect().catch(() => undefined);
    this.stopping = false;
    await this.rejoin();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.closeActive();
    this.result.gaps = this.gaps.gaps;
    if (this.pendingRecoveryFrom !== null && Date.now() - this.pendingRecoveryFrom > RECOVERY_GRACE_MS)
      this.result.lostAfterChaos = true;
    await this.room?.disconnect().catch(() => undefined);
    this.room = null;
  }
}
