// Micrófono del guía (plan A10): pista de LiveKit con las opciones de §6.6 y medidor de nivel (dBFS).
import {
  AudioPresets,
  createLocalAudioTrack,
  type LocalAudioTrack,
  Track,
  type TrackPublishOptions,
} from 'livekit-client';

export const MIC_CAPTURE = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
} as const;

export const MIC_PUBLISH: TrackPublishOptions = {
  name: 'guide-mic',
  source: Track.Source.Microphone,
  dtx: true,
  red: true,
  audioPreset: AudioPresets.speech,
};

export interface MicTrack {
  readonly mediaStreamTrack: MediaStreamTrack;
  mute(): Promise<unknown>;
  unmute(): Promise<unknown>;
  stop(): void;
}

export type MicFactory = () => Promise<LocalAudioTrack>;
export const createMicTrack: MicFactory = () => createLocalAudioTrack({ ...MIC_CAPTURE });

export interface LevelMeter {
  /** Nivel RMS actual en dBFS (−∞..0). */
  readDbfs(): number;
  stop(): void;
}

export type MeterFactory = (track: MediaStreamTrack) => LevelMeter;

export const createLevelMeter: MeterFactory = (track) => {
  const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!AC) return { readDbfs: () => Number.NEGATIVE_INFINITY, stop: () => {} };
  const ctx = new AC();
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  void ctx.resume().catch(() => undefined);
  return {
    readDbfs() {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const x of buf) sum += x * x;
      const rms = Math.sqrt(sum / buf.length);
      return rms > 0 ? 20 * Math.log10(rms) : Number.NEGATIVE_INFINITY;
    },
    stop() {
      source.disconnect();
      void ctx.close().catch(() => undefined);
    },
  };
};

/** dBFS → 0..1 para la barra de nivel (−60 dBFS = 0, 0 dBFS = 1). */
export const dbfsToUnit = (db: number): number => (Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 60) / 60)) : 0);
