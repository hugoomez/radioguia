// Salida de audio del oyente (plan A09 §3, §6, §7). Dos "canales": `main` (tr-{lang}, o guide-mic si lang = es) y
// `orig` (guide-mic de respaldo o de fondo). Cada uno con su <audio> añadido al DOM ANTES de asignar la pista; en
// Safari se llama a play() explícitamente. El volumen va por RemoteAudioTrack.setVolume (con webAudioMix funciona
// también en iOS, donde HTMLMediaElement.volume es de solo lectura).
import type { RemoteAudioTrack } from 'livekit-client';
import { isBrowser, isSafari } from './support';

export type AudioChannel = 'main' | 'orig';

export interface AudioSink {
  /** Llamar DENTRO del gesto del usuario: crea los <audio> y los desbloquea. */
  unlock(): void;
  attach(channel: AudioChannel, track: RemoteAudioTrack): void;
  detach(channel: AudioChannel): void;
  setVolume(channel: AudioChannel, volume: number): void;
  /** ¿Ha llegado audio con energía por ese canal desde la última llamada? */
  hasEnergy(channel: AudioChannel): Promise<boolean>;
  setPaused(paused: boolean): void;
  dispose(): void;
}

interface ChannelState {
  el: HTMLAudioElement | null;
  track: RemoteAudioTrack | null;
  volume: number;
  lastEnergy: number | null;
}

/** Energía mínima (∑ audioLevel² · s) entre dos muestras para considerar que "suena". */
const ENERGY_EPSILON = 1e-6;

export function createAudioSink(): AudioSink {
  const ch: Record<AudioChannel, ChannelState> = {
    main: { el: null, track: null, volume: 1, lastEnergy: null },
    orig: { el: null, track: null, volume: 0, lastEnergy: null },
  };
  let paused = false;

  const ensureEl = (c: AudioChannel): HTMLAudioElement | null => {
    if (!isBrowser()) return null;
    const s = ch[c];
    if (!s.el) {
      const el = document.createElement('audio');
      el.autoplay = true;
      el.setAttribute('playsinline', '');
      el.dataset.rgAudio = c;
      el.style.display = 'none';
      document.body.appendChild(el);
      s.el = el;
    }
    return s.el;
  };

  const applyVolume = (c: AudioChannel) => {
    const s = ch[c];
    s.track?.setVolume(paused ? 0 : s.volume);
  };

  return {
    unlock() {
      for (const c of ['main', 'orig'] as const) {
        const el = ensureEl(c);
        el?.play().catch(() => undefined);
      }
    },
    attach(c, track) {
      const s = ch[c];
      if (s.track === track) return;
      if (s.track) s.track.detach();
      const el = ensureEl(c);
      s.track = track;
      s.lastEnergy = null;
      if (el) {
        track.attach(el);
        if (isSafari()) el.play().catch(() => undefined);
      }
      applyVolume(c);
    },
    detach(c) {
      const s = ch[c];
      s.track?.detach();
      s.track = null;
      s.lastEnergy = null;
    },
    setVolume(c, v) {
      ch[c].volume = Math.max(0, Math.min(1, v));
      applyVolume(c);
    },
    async hasEnergy(c) {
      const t = ch[c].track;
      if (!t) return false;
      try {
        const report = await t.getRTCStatsReport();
        let energy: number | null = null;
        report?.forEach((r: { type?: string; kind?: string; totalAudioEnergy?: number }) => {
          if (r.type === 'inbound-rtp' && r.kind === 'audio' && typeof r.totalAudioEnergy === 'number') {
            energy = r.totalAudioEnergy;
          }
        });
        if (energy === null) return false;
        const prev = ch[c].lastEnergy;
        ch[c].lastEnergy = energy;
        return prev !== null && (energy as number) - prev > ENERGY_EPSILON;
      } catch {
        return false;
      }
    },
    setPaused(p) {
      paused = p;
      applyVolume('main');
      applyVolume('orig');
      if (!p) for (const c of ['main', 'orig'] as const) ch[c].el?.play().catch(() => undefined);
    },
    dispose() {
      for (const c of ['main', 'orig'] as const) {
        ch[c].track?.detach();
        ch[c].track = null;
        ch[c].el?.remove();
        ch[c].el = null;
      }
    },
  };
}
