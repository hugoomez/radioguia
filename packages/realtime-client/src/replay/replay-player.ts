// Replay de la demo (plan B2, A11): reproduce una línea de tiempo grabada y su audio sin red.
// `preload()` al abrir el proyector descarga la línea de tiempo y los WAV a memoria (blobs); `play()` ya no
// necesita conexión. Ficheros servidos por /api/v1/replay/[file] (de fixtures/demo-replay/). Si aún no existe la
// grabación (B13), se usa la línea de tiempo escrita a mano que va dentro del paquete.
import { type Lang, type RealtimeMessage, type Timeline, TimelineSchema } from '@radioguia/contracts';
import { loadDemoTimeline, TimelinePlayer } from '../mock/core';

export interface ReplaySource {
  timeline: Timeline;
  /** URL de objeto (blob:) del audio por idioma, ya en memoria. */
  audio: Partial<Record<Lang, string>>;
  origin: 'recorded' | 'bundled';
}

export interface ReplayDeps {
  fetch: typeof fetch;
  baseUrl: string;
  createObjectURL: (b: Blob) => string;
  revokeObjectURL: (u: string) => void;
  createAudio: (src: string) => { play(): Promise<void>; pause(): void; currentTime: number };
  bundledTimeline: () => Promise<Timeline>;
}

const defaultDeps = (): ReplayDeps => ({
  fetch: (...a) => fetch(...a),
  baseUrl: '',
  createObjectURL: (b) => URL.createObjectURL(b),
  revokeObjectURL: (u) => URL.revokeObjectURL(u),
  createAudio: (src) => {
    const el = new Audio(src);
    el.preload = 'auto';
    return el;
  },
  bundledTimeline: loadDemoTimeline,
});

export class ReplayPlayer {
  private source: ReplaySource | null = null;
  private loading: Promise<ReplaySource> | null = null;
  private player: TimelinePlayer | null = null;
  private audioEl: ReturnType<ReplayDeps['createAudio']> | null = null;
  private readonly deps: ReplayDeps;

  constructor(
    deps: Partial<ReplayDeps> = {},
    /** Idioma que suena por los altavoces del proyector. */
    private readonly audioLang: Lang = 'en',
  ) {
    this.deps = { ...defaultDeps(), ...deps };
  }

  get isPlaying(): boolean {
    return this.player?.isPlaying ?? false;
  }

  get loaded(): ReplaySource | null {
    return this.source;
  }

  /** Descarga todo a memoria. Idempotente. No lanza: si falla la grabación, usa la línea de tiempo incluida. */
  preload(): Promise<ReplaySource> {
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<ReplaySource> {
    const url = (f: string) => `${this.deps.baseUrl}/api/v1/replay/${encodeURIComponent(f)}`;
    try {
      const res = await this.deps.fetch(url('timeline.json'), { cache: 'no-store' });
      if (res.ok) {
        const timeline = TimelineSchema.parse(await res.json());
        const audio: ReplaySource['audio'] = {};
        const file = timeline.audio[this.audioLang];
        if (file) {
          const a = await this.deps.fetch(url(file));
          if (a.ok) audio[this.audioLang] = this.deps.createObjectURL(await a.blob());
        }
        this.source = { timeline, audio, origin: 'recorded' };
        return this.source;
      }
    } catch {
      // sin red o sin grabación: línea de tiempo incluida
    }
    this.source = { timeline: await this.deps.bundledTimeline(), audio: {}, origin: 'bundled' };
    return this.source;
  }

  async play(opts: { sessionId: string; onMessage: (m: RealtimeMessage) => void; onEnd?: () => void }): Promise<void> {
    this.stop();
    const src = await this.preload();
    this.player = new TimelinePlayer(src.timeline, {
      sessionId: opts.sessionId,
      onMessage: opts.onMessage,
      onEnd: () => {
        this.audioEl?.pause();
        opts.onEnd?.();
      },
    });
    const audioUrl = src.audio[this.audioLang];
    if (audioUrl) {
      this.audioEl = this.deps.createAudio(audioUrl);
      this.audioEl.currentTime = 0;
      void this.audioEl.play().catch(() => undefined);
    }
    this.player.start();
  }

  stop(): void {
    this.player?.stop();
    this.player = null;
    this.audioEl?.pause();
    this.audioEl = null;
  }

  dispose(): void {
    this.stop();
    for (const u of Object.values(this.source?.audio ?? {})) if (u) this.deps.revokeObjectURL(u);
    this.source = null;
    this.loading = null;
  }
}
