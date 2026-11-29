// Entrada de audio (BRIEFING §8.2): suscripción SOLO a guide-mic del guía, AudioStream a 16 kHz mono en trozos
// de 40 ms (640 muestras) y VAD simple por energía para `status.guide.speaking` (solo UI).
import {
  AudioStream,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  RoomEvent,
  TrackKind,
  type TrackPublication,
} from '@livekit/rtc-node';
import { TRACK } from '@radioguia/contracts';
import type { Logger } from '../log';
import { isGuide } from './room';

export const IN_SAMPLE_RATE = 16000;
export const IN_CHUNK_MS = 40;
export const IN_CHUNK_SAMPLES = (IN_SAMPLE_RATE * IN_CHUNK_MS) / 1000;

/** VAD por energía: RMS > −45 dBFS durante 200 ms para empezar; 600 ms por debajo para terminar. */
export class EnergyVad {
  private aboveMs = 0;
  private belowMs = 0;
  speaking = false;

  constructor(
    private readonly thresholdDbfs = -45,
    private readonly onMs = 200,
    private readonly offMs = 600,
  ) {}

  static dbfs(pcm: Int16Array): number {
    if (pcm.length === 0) return -Infinity;
    let sum = 0;
    for (const s of pcm) sum += s * s;
    const rms = Math.sqrt(sum / pcm.length) / 32768;
    return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  }

  push(pcm: Int16Array, ms: number): boolean {
    if (EnergyVad.dbfs(pcm) > this.thresholdDbfs) {
      this.aboveMs += ms;
      this.belowMs = 0;
      if (this.aboveMs >= this.onMs) this.speaking = true;
    } else {
      this.belowMs += ms;
      this.aboveMs = 0;
      if (this.belowMs >= this.offMs) this.speaking = false;
    }
    return this.speaking;
  }
}

export interface GuideAudioHandlers {
  /** Un trozo de 40 ms a 16 kHz mono; `wallMs` = hora de pared en que se recibió. */
  onAudio(pcm16k: Int16Array, wallMs: number): void;
  /** El micro del guía aparece/desaparece (publicado y sin silenciar). */
  onMicChange(active: boolean): void;
}

export interface GuideState {
  connected: boolean;
  micPublished: boolean;
  speaking: boolean;
}

export class GuideAudioInput {
  private stream: AudioStream | null = null;
  private trackSid: string | null = null;
  private muted = false;
  private closed = false;
  private readonly vad = new EnergyVad();
  /** Hora de pared de la primera muestra recibida (BRIEFING §8.2 `streamStartWallMs`). */
  firstAudioWallMs: number | null = null;
  framesIn = 0;

  constructor(
    private readonly room: Room,
    private readonly handlers: GuideAudioHandlers,
    private readonly log: Logger,
  ) {}

  start(): void {
    this.room.on(RoomEvent.TrackPublished, this.onPublished);
    this.room.on(RoomEvent.TrackSubscribed, this.onSubscribed);
    this.room.on(RoomEvent.TrackUnsubscribed, this.onUnsubscribed);
    this.room.on(RoomEvent.TrackUnpublished, this.onUnpublished);
    this.room.on(RoomEvent.TrackMuted, this.onMuted);
    this.room.on(RoomEvent.TrackUnmuted, this.onUnmuted);
    for (const p of this.room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) this.onPublished(pub, p);
    }
  }

  state(): GuideState {
    const connected = [...this.room.remoteParticipants.values()].some(isGuide);
    const micPublished = connected && this.trackSid !== null && !this.muted;
    return { connected, micPublished, speaking: micPublished && this.vad.speaking };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.room.off(RoomEvent.TrackPublished, this.onPublished);
    this.room.off(RoomEvent.TrackSubscribed, this.onSubscribed);
    this.room.off(RoomEvent.TrackUnsubscribed, this.onUnsubscribed);
    this.room.off(RoomEvent.TrackUnpublished, this.onUnpublished);
    this.room.off(RoomEvent.TrackMuted, this.onMuted);
    this.room.off(RoomEvent.TrackUnmuted, this.onUnmuted);
    await this.stopStream();
  }

  private isGuideMic(pub: TrackPublication, p: RemoteParticipant): boolean {
    return isGuide(p) && pub.kind === TrackKind.KIND_AUDIO && pub.name === TRACK.guideMic;
  }

  private readonly onPublished = (pub: RemoteTrackPublication, p: RemoteParticipant): void => {
    if (!this.isGuideMic(pub, p) || pub.subscribed) return;
    this.log.info({ identity: p.identity }, 'guide-mic publicado: suscribiendo');
    pub.setSubscribed(true);
  };

  private readonly onSubscribed = (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant): void => {
    if (!this.isGuideMic(pub, p)) return;
    void this.stopStream().then(() => this.readTrack(track, pub));
  };

  private readonly onUnsubscribed = (_t: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant): void => {
    if (this.isGuideMic(pub, p) && pub.sid === this.trackSid) void this.lost('unsubscribed');
  };

  private readonly onUnpublished = (pub: RemoteTrackPublication, p: RemoteParticipant): void => {
    if (this.isGuideMic(pub, p) && pub.sid === this.trackSid) void this.lost('unpublished');
  };

  private readonly onMuted = (pub: TrackPublication): void => {
    if (pub.sid !== this.trackSid || this.muted) return;
    this.muted = true;
    this.handlers.onMicChange(false);
  };

  private readonly onUnmuted = (pub: TrackPublication): void => {
    if (pub.sid !== this.trackSid || !this.muted) return;
    this.muted = false;
    this.handlers.onMicChange(true);
  };

  private async lost(why: string): Promise<void> {
    this.log.warn({ why }, 'guide-mic perdido');
    await this.stopStream();
    this.handlers.onMicChange(false);
  }

  private async stopStream(): Promise<void> {
    const s = this.stream;
    this.stream = null;
    this.trackSid = null;
    if (s) await s.cancel().catch(() => undefined);
  }

  private readTrack(track: RemoteTrack, pub: RemoteTrackPublication): void {
    if (this.closed) return;
    const stream = new AudioStream(track, {
      sampleRate: IN_SAMPLE_RATE,
      numChannels: 1,
      frameSizeMs: IN_CHUNK_MS,
    });
    this.stream = stream;
    this.trackSid = pub.sid ?? null;
    this.muted = pub.muted ?? false;
    this.handlers.onMicChange(!this.muted);
    void (async () => {
      const reader = stream.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done || this.closed || this.stream !== stream) break;
          // Copia: el búfer del frame no es nuestro.
          const pcm = value.data.slice();
          const now = Date.now();
          this.firstAudioWallMs ??= now;
          this.framesIn += 1;
          this.vad.push(pcm, (pcm.length * 1000) / IN_SAMPLE_RATE);
          this.handlers.onAudio(pcm, now);
        }
      } catch (err) {
        if (!this.closed) this.log.warn({ err }, 'lectura de guide-mic interrumpida');
      } finally {
        reader.releaseLock();
      }
    })();
  }
}
