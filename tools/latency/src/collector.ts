// Bots del banco de retraso (plan B §B08.2), con rtc-node:
// - LangCollector: un oyente por idioma; recibe caption/status y graba la envolvente de tr-{lang} (no el audio).
// - OriginalCollector: oyente `es`; graba la envolvente de guide-mic para medir la voz original.
// - LoadListeners: N oyentes de carga que solo se suscriben a su pista (mientras no esté el loadtest de A, A15).
// - syncClock: desfase con el reloj del worker por `rg.ping` (la muestra de menor RTT de 5, BRIEFING §6.5).
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import {
  type CaptionEvent,
  decodeMessage,
  IDENTITY,
  type Lang,
  PingResponseSchema,
  RPC,
  roomName,
  type TargetLang,
  TOPIC,
  TRACK,
} from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { type EnvelopePoint, rmsDb } from './audio-onset';

export interface LiveKitTarget {
  url: string;
  apiKey: string;
  apiSecret: string;
  sessionId: string;
}

let counter = 0;
const anonId = (tag: string) => `${tag}${Date.now().toString(36)}${(counter++).toString(36)}`.slice(0, 24);

async function listenerToken(t: LiveKitTarget, identity: string, lang: Lang): Promise<string> {
  const at = new AccessToken(t.apiKey, t.apiSecret, { identity, ttl: '2h', attributes: { role: 'listener', lang } });
  at.addGrant({
    roomJoin: true,
    room: roomName(t.sessionId),
    canSubscribe: true,
    canPublish: false,
    canPublishData: true,
  });
  return at.toJwt();
}

/** Lee una pista de audio a 48 kHz en tramas de 10 ms y apunta su energía con la hora de llegada. */
function recordEnvelope(track: RemoteTrack, out: EnvelopePoint[]): void {
  void (async () => {
    const reader = new AudioStream(track, { sampleRate: 48000, numChannels: 1, frameSizeMs: 10 }).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.push({ t: Date.now(), db: rmsDb(value.data) });
    }
  })().catch(() => undefined);
}

abstract class Bot {
  readonly room = new Room();
  constructor(
    protected readonly target: LiveKitTarget,
    protected readonly lang: Lang,
    private readonly track: string | null,
  ) {
    this.room.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => this.maybeSubscribe(pub));
  }

  protected maybeSubscribe(pub: RemoteTrackPublication): void {
    if (this.track && pub.name === this.track && !pub.subscribed) pub.setSubscribed(true);
  }

  async join(tag: string): Promise<void> {
    const identity = IDENTITY.listener(anonId(tag));
    await this.room.connect(this.target.url, await listenerToken(this.target, identity, this.lang), {
      autoSubscribe: false,
      dynacast: false,
    });
    for (const p of this.room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) this.maybeSubscribe(pub);
    }
  }

  async leave(): Promise<void> {
    await this.room.disconnect().catch(() => undefined);
  }
}

export class LangCollector extends Bot {
  readonly captions: CaptionEvent[] = [];
  readonly envelope: EnvelopePoint[] = [];
  lagHighAlerts = 0;
  /** Último `status.costUsd` del worker (solo directo). */
  lastCostUsd: number | null = null;
  private lastAlert = 'none';

  constructor(target: LiveKitTarget, lang: TargetLang) {
    super(target, lang, TRACK.translated(lang));
    this.room.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
      const msg = decodeMessage(payload);
      if (topic === TOPIC.caption && msg?.type === 'caption' && msg.lang === lang) this.captions.push(msg);
      if (topic === TOPIC.status && msg?.type === 'status') {
        if (msg.alert === 'lag_high' && this.lastAlert !== 'lag_high') this.lagHighAlerts += 1;
        this.lastAlert = msg.alert;
        this.lastCostUsd = msg.costUsd;
      }
    });
    this.room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === TrackKind.KIND_AUDIO) recordEnvelope(track, this.envelope);
    });
  }

  get language(): TargetLang {
    return this.lang as TargetLang;
  }
}

export class OriginalCollector extends Bot {
  readonly envelope: EnvelopePoint[] = [];
  constructor(target: LiveKitTarget) {
    super(target, 'es', TRACK.guideMic);
    this.room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === TrackKind.KIND_AUDIO) recordEnvelope(track, this.envelope);
    });
  }
}

/** Oyente de carga: se suscribe a su pista y descarta el audio (no lo decodifica a PCM). */
class LoadBot extends Bot {}

export class LoadListeners {
  private readonly bots: LoadBot[] = [];
  connected = 0;

  constructor(
    private readonly target: LiveKitTarget,
    private readonly langs: readonly Lang[],
    private readonly count: number,
  ) {}

  /** Reparte los oyentes entre los idiomas (incluido `es`, que escucha guide-mic). */
  async start(): Promise<void> {
    const joins: Promise<void>[] = [];
    for (let i = 0; i < this.count; i++) {
      const lang = this.langs[i % this.langs.length] ?? 'es';
      const bot = new LoadBot(this.target, lang, lang === 'es' ? TRACK.guideMic : TRACK.translated(lang as TargetLang));
      this.bots.push(bot);
      joins.push(
        bot.join('load').then(
          () => {
            this.connected += 1;
          },
          () => undefined,
        ),
      );
    }
    await Promise.all(joins);
  }

  async stop(): Promise<void> {
    await Promise.all(this.bots.map((b) => b.leave()));
  }
}

/**
 * Desfase local − worker (ms): 5 `rg.ping`, la muestra de menor RTT, offset = (t0 + rtt/2) − workerNowMs.
 * Si el worker no responde (rg.ping es B10), null.
 */
export async function syncClock(room: Room): Promise<number | null> {
  let best: { rtt: number; offset: number } | null = null;
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    try {
      const raw = await room.localParticipant?.performRpc({
        destinationIdentity: IDENTITY.translator,
        method: RPC.ping,
        payload: '{}',
        responseTimeout: 1500,
      });
      const t1 = Date.now();
      const { workerNowMs } = PingResponseSchema.parse(JSON.parse(raw ?? '{}'));
      const rtt = t1 - t0;
      const offset = t0 + rtt / 2 - workerNowMs;
      if (!best || rtt < best.rtt) best = { rtt, offset };
    } catch {
      if (i === 0) return null; // no responde: no tiene sentido insistir
    }
  }
  return best ? Math.round(best.offset) : null;
}
