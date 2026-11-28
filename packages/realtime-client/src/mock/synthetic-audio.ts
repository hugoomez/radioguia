// Audio sintético del modo simulado: un tono suave por cada final del idioma elegido, con la duración del segmento,
// para que el reproductor tenga algo que "sonar". Solo en el navegador; en Node (tests) no hace nada.
import type { Lang } from '@radioguia/contracts';

const BASE_HZ: Record<Lang, number> = { es: 196, en: 220, fr: 247, de: 262, it: 294, pt: 330 };

export class SyntheticVoice {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private volume = 0.8;
  private paused = false;

  constructor(private readonly muted: boolean) {}

  /** Llamar dentro del gesto del usuario (desbloquea el audio en iOS). */
  async unlock(): Promise<boolean> {
    if (this.muted || typeof window === 'undefined') return true;
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    this.ctx ??= new Ctor();
    if (!this.gain) {
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.volume * 0.15;
      this.gain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => undefined);
    return this.ctx.state === 'running';
  }

  get canPlay(): boolean {
    return this.muted || this.ctx?.state === 'running';
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.gain) this.gain.gain.value = this.volume * 0.15;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  /** Sílabas de 120–250 ms con envolvente suave durante `durationMs`. */
  speak(lang: Lang, durationMs: number): void {
    if (this.muted || this.paused || !this.ctx || !this.gain || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.02;
    const end = t + durationMs / 1000;
    let i = 0;
    while (t < end) {
      const syl = 0.12 + ((i * 37) % 13) / 100;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = BASE_HZ[lang] * (1 + (((i * 7) % 5) - 2) * 0.04);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.03);
      env.gain.linearRampToValueAtTime(0, t + syl);
      osc.connect(env).connect(this.gain);
      osc.start(t);
      osc.stop(t + syl + 0.01);
      t += syl + (i % 4 === 3 ? 0.18 : 0.04);
      i += 1;
    }
  }

  dispose(): void {
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.gain = null;
  }
}
