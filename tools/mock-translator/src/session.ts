// Una sesión del mock-translator: se une a la sala como `translator`, publica tr-{lang}, reproduce la línea de tiempo
// de la demo como si fuera el pipeline real, cuenta oyentes, responde a RPC y manda métricas sintéticas.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AudioFrame,
  AudioSource,
  LocalAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
} from '@livekit/rtc-node';
import {
  type CaptionEvent,
  decodeMessage,
  encodeMessage,
  type Lang,
  LIMITS,
  type MetricsBatch,
  PARTICIPANT_ATTR,
  type RealtimeMessage,
  RPC,
  type StartSessionRequest,
  type StatusEvent,
  type TargetLang,
  type Timeline,
  TOPIC,
  TRACK,
  type WorkerSummary,
} from '@radioguia/contracts';
import { DEMO_TIMELINE } from '@radioguia/realtime-client/demo-timeline';
import { TimelinePlayer } from '@radioguia/realtime-client/timeline-player';
import type { TranslatorSession } from './server';
import { type Pcm, readWav } from './wav';

const SAMPLE_RATE = 48000;
const FRAME_MS = 10;
const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000;
const REPLAY_DIR = fileURLToPath(new URL('../../../fixtures/demo-replay/', import.meta.url));

export interface Log {
  info: (obj: object, msg?: string) => void;
  warn: (obj: object, msg?: string) => void;
}

interface LangAudio {
  source: AudioSource;
  track: LocalAudioTrack;
  wav: Pcm | null;
  wavPos: number;
  busyUntil: number;
}

export class MockTranslatorSession implements TranslatorSession {
  state: TranslatorSession['state'] = 'starting';
  private readonly room = new Room();
  private player: TimelinePlayer | null = null;
  private readonly audio = new Map<TargetLang, LangAudio>();
  private readonly ring = new Map<Lang, CaptionEvent[]>();
  private lastStatus: StatusEvent | null = null;
  private metricsTimer: NodeJS.Timeout | null = null;
  private readonly startedAt = Date.now();
  private flags = 0;
  private guideFrames = 0;
  private peak: Record<string, number> = {};

  constructor(
    private readonly req: StartSessionRequest,
    private readonly log: Log,
    private readonly timeline: Timeline = DEMO_TIMELINE,
  ) {}

  async start(): Promise<void> {
    const { livekit, targetLangs, sessionId } = this.req;
    this.room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) =>
      this.onData(payload, participant, topic),
    );
    this.room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => this.onTrack(track, participant));
    await this.room.connect(livekit.serverUrl, livekit.token, { autoSubscribe: true, dynacast: false });
    await this.room.localParticipant?.setAttributes({ [PARTICIPANT_ATTR.role]: 'translator' });

    for (const lang of targetLangs) {
      const source = new AudioSource(SAMPLE_RATE, 1);
      const track = LocalAudioTrack.createAudioTrack(TRACK.translated(lang), source);
      await this.room.localParticipant?.publishTrack(
        track,
        new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
      );
      const wavPath = `${REPLAY_DIR}${lang}.wav`;
      this.audio.set(lang, {
        source,
        track,
        wav: existsSync(wavPath) ? readWav(wavPath) : null,
        wavPos: 0,
        busyUntil: 0,
      });
    }

    this.room.localParticipant?.registerRpcMethod(RPC.backfill, async (data) => {
      const req = JSON.parse(data.payload) as { lang: Lang; sinceSeq: number };
      const captions = (this.ring.get(req.lang) ?? [])
        .filter((c) => c.seq > req.sinceSeq)
        .slice(-LIMITS.backfillMaxSegments);
      return JSON.stringify({ captions });
    });
    this.room.localParticipant?.registerRpcMethod(RPC.ping, async () => JSON.stringify({ workerNowMs: Date.now() }));

    const langs = new Set<string>(['es', ...targetLangs]);
    this.player = new TimelinePlayer(this.timeline, {
      sessionId,
      loop: true,
      onMessage: (m) => {
        if (m.type === 'caption' && !langs.has(m.lang)) return;
        void this.publish(m);
      },
    });
    this.player.start();
    this.state = 'live';
    this.metricsTimer = setInterval(() => void this.sendMetrics(), 10_000);
    this.log.info({ sessionId, targetLangs }, 'mock-translator: sesión en directo');
  }

  async prewarm(): Promise<void> {
    // Nada que calentar: no hay motores reales.
  }

  stats(): StatusEvent | null {
    return this.lastStatus;
  }

  async stop(reason: string): Promise<void> {
    if (this.state === 'ending' || this.state === 'ended') return;
    this.state = 'ending';
    this.player?.stop();
    if (this.lastStatus) await this.publish({ ...this.lastStatus, state: 'ending', atMs: Date.now() });
    await new Promise((r) => setTimeout(r, 1000));
    if (this.lastStatus)
      await this.publish({ ...this.lastStatus, state: 'ended', endedReason: reason, atMs: Date.now() });
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    await this.sendSummary(reason);
    await this.room.disconnect();
    this.state = 'ended';
    this.log.info(
      { sessionId: this.req.sessionId, reason, guideFrames: this.guideFrames },
      'mock-translator: sesión terminada',
    );
  }

  private listenersByLang(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const p of this.room.remoteParticipants.values()) {
      if (!p.identity.startsWith('listener_')) continue;
      const lang = p.attributes[PARTICIPANT_ATTR.lang] ?? 'es';
      counts[lang] = (counts[lang] ?? 0) + 1;
    }
    return counts;
  }

  private async publish(msg: RealtimeMessage): Promise<void> {
    let out = msg;
    if (msg.type === 'status') {
      const counts = this.listenersByLang();
      const guide = [...this.room.remoteParticipants.values()].find((p) => p.identity.startsWith('guide_'));
      const langs: StatusEvent['langs'] = {};
      for (const lang of this.req.targetLangs) {
        const base = msg.langs[lang] ?? msg.langs.en;
        if (base) langs[lang] = { ...base, listeners: counts[lang] ?? 0 };
        this.peak[lang] = Math.max(this.peak[lang] ?? 0, counts[lang] ?? 0);
      }
      this.peak.es = Math.max(this.peak.es ?? 0, counts.es ?? 0);
      out = {
        ...msg,
        sourceListeners: counts.es ?? 0,
        langs,
        flagsTotal: this.flags,
        // Sin guía real conectado, se mantiene la "voz" de la línea de tiempo para que la demo avance.
        guide: guide ? { ...msg.guide, connected: true } : msg.guide,
      };
      this.lastStatus = out;
    } else if (msg.type === 'caption') {
      if (msg.kind === 'final') {
        const ring = [...(this.ring.get(msg.lang) ?? []), msg].slice(-LIMITS.backfillMaxSegments);
        this.ring.set(msg.lang, ring);
        if (msg.audio && !msg.audio.skipped && msg.lang !== 'es') this.scheduleAudio(msg.lang as TargetLang, msg.audio);
      }
    }
    const topic = out.type === 'caption' ? TOPIC.caption : TOPIC.status;
    await this.room.localParticipant?.publishData(encodeMessage(out), { reliable: true, topic }).catch(() => undefined);
  }

  private scheduleAudio(lang: TargetLang, audio: NonNullable<CaptionEvent['audio']>): void {
    const a = this.audio.get(lang);
    if (!a) return;
    const startAt = Math.max(audio.plannedStartMs, a.busyUntil, Date.now());
    a.busyUntil = startAt + audio.durationMs;
    setTimeout(() => void this.playSegment(lang, a, audio.durationMs), startAt - Date.now());
  }

  /** Empuja `durationMs` de audio en tramas de 10 ms: el WAV de fixtures/demo-replay si existe, si no un tono suave. */
  private async playSegment(lang: TargetLang, a: LangAudio, durationMs: number): Promise<void> {
    const frames = Math.round(durationMs / FRAME_MS);
    const freq = { en: 220, fr: 247, de: 262, it: 294, pt: 330 }[lang];
    for (let f = 0; f < frames && this.state === 'live'; f++) {
      const data = new Int16Array(FRAME_SAMPLES);
      for (let i = 0; i < FRAME_SAMPLES; i++) {
        if (a.wav) {
          const ratio = a.wav.sampleRate / SAMPLE_RATE;
          data[i] = a.wav.samples[Math.floor(a.wavPos * ratio) % a.wav.samples.length] ?? 0;
          a.wavPos += 1;
        } else {
          const n = f * FRAME_SAMPLES + i;
          const env = Math.min(1, n / 2400, (frames * FRAME_SAMPLES - n) / 2400);
          const syllable = 0.55 + 0.45 * Math.sin((2 * Math.PI * n) / (SAMPLE_RATE * 0.18));
          data[i] = Math.round(3000 * env * syllable * Math.sin((2 * Math.PI * freq * n) / SAMPLE_RATE));
        }
      }
      await a.source.captureFrame(new AudioFrame(data, SAMPLE_RATE, 1, FRAME_SAMPLES));
    }
  }

  private onData(payload: Uint8Array, participant: RemoteParticipant | undefined, topic: string | undefined): void {
    const msg = decodeMessage(payload);
    if (!msg) return;
    if (topic === TOPIC.control && msg.type === 'control' && participant?.identity.startsWith('guide_')) {
      if (msg.action === 'pause') this.player?.pause();
      if (msg.action === 'resume') this.player?.start();
      this.log.info({ action: msg.action }, 'mock-translator: control del guía');
    }
    if (topic === TOPIC.flag && msg.type === 'flag') this.flags += 1;
  }

  /** Se suscribe a guide-mic para que A pueda medir que la pista llega; no la procesa. */
  private onTrack(track: RemoteTrack, participant: RemoteParticipant): void {
    if (track.kind !== TrackKind.KIND_AUDIO || !participant.identity.startsWith('guide_')) return;
    this.log.info({ identity: participant.identity }, 'mock-translator: recibiendo guide-mic');
    void (async () => {
      const { AudioStream } = await import('@livekit/rtc-node');
      const reader = new AudioStream(track, 16000, 1).getReader();
      while (this.state === 'live') {
        const { done } = await reader.read();
        if (done) break;
        this.guideFrames += 1;
      }
      reader.releaseLock();
    })().catch(() => undefined);
  }

  private async post(path: string, body: unknown): Promise<void> {
    const url = `${this.req.callback.baseUrl.replace(/\/$/, '')}${path}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { authorization: `Bearer ${this.req.callback.token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(3000),
        });
        if (res.ok) return;
      } catch {
        // las métricas nunca bloquean la sesión
      }
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }

  private async sendMetrics(): Promise<void> {
    const s = this.lastStatus;
    if (!s) return;
    const toMs = Date.now() - this.startedAt;
    const batch: MetricsBatch = {
      sessionId: this.req.sessionId,
      buckets: this.req.targetLangs.flatMap((lang) => {
        const l = s.langs[lang];
        if (!l) return [];
        return [
          {
            lang,
            fromMs: Math.max(0, toMs - 10_000),
            toMs,
            lagP50Ms: l.lagP50Ms,
            lagP95Ms: l.lagP95Ms,
            lagMaxMs: l.lagP95Ms + 300,
            queueMaxMs: l.queueMs,
            speedAvg: l.speed,
            segments: 2,
            droppedSegments: 0,
            ttsSeconds: 7,
            sttSeconds: 10,
            listenersMax: l.listeners,
            flags: 0,
          },
        ];
      }),
    };
    await this.post(`/api/internal/sessions/${this.req.sessionId}/metrics`, batch);
  }

  private async sendSummary(reason: string): Promise<void> {
    const s = this.lastStatus;
    const langs: WorkerSummary['langs'] = {};
    for (const lang of this.req.targetLangs) {
      const l = s?.langs[lang];
      langs[lang] = {
        listenersPeak: this.peak[lang] ?? 0,
        lagP50Ms: l?.lagP50Ms ?? 0,
        lagP95Ms: l?.lagP95Ms ?? 0,
        lagMaxMs: (l?.lagP95Ms ?? 0) + 300,
        segments: 9,
        droppedSegments: 0,
        ttsSeconds: 40,
        flags: 0,
      };
    }
    const summary: WorkerSummary = {
      sessionId: this.req.sessionId,
      endedReason: (['guide_ended', 'admin', 'timeout'].includes(reason)
        ? reason
        : 'error') as WorkerSummary['endedReason'],
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      speakingSec: s?.speakingSec ?? 0,
      costUsd: s?.costUsd ?? 0,
      sourceListenersPeak: this.peak.es ?? 0,
      langs,
    };
    await this.post(`/api/internal/sessions/${this.req.sessionId}/summary`, summary);
  }
}
