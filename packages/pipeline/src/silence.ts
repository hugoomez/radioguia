// Recorte de silencios al principio y al final de cada segmento sintetizado (BRIEFING §8.5, N1–N3):
// N1 deja como mucho 80 ms en cada borde; N2/N3 ("máx. 40 ms entre segmentos") 20 ms en cada borde.
// En streaming: el silencio que sigue al último sonido se retiene. Si vuelve a haber voz, sale entero (las pausas
// internas no se tocan); si termina el segmento, se recorta a `keepMs`.

export interface SilenceTrimmerOptions {
  sampleRate: number;
  /** Silencio máximo que se deja en cada borde (ms). */
  keepMs: number;
  /** Amplitud por debajo de la cual una muestra es silencio (s16). 100 ≈ −50 dBFS. */
  threshold?: number;
}

export class SilenceTrimmer {
  private started = false;
  private held: Int16Array = new Int16Array(0);
  private readonly keep: number;
  private readonly threshold: number;
  trimmedSamples = 0;

  constructor(o: SilenceTrimmerOptions) {
    this.keep = Math.round((o.keepMs * o.sampleRate) / 1000);
    this.threshold = o.threshold ?? 100;
  }

  /** Devuelve lo que ya se puede emitir. */
  push(pcm: Int16Array): Int16Array {
    let all = concat(this.held, pcm);
    if (!this.started) {
      const first = firstLoud(all, this.threshold);
      if (first === -1) {
        // Todo silencio de momento: se guarda como mucho `keep` muestras.
        const drop = Math.max(0, all.length - this.keep);
        this.trimmedSamples += drop;
        this.held = all.slice(drop);
        return new Int16Array(0);
      }
      const from = Math.max(0, first - this.keep);
      this.trimmedSamples += from;
      all = all.subarray(from);
      this.started = true;
    }
    const last = lastLoud(all, this.threshold);
    if (last === -1) {
      // Solo silencio desde el último sonido: se retiene hasta saber si vuelve la voz o acaba el segmento.
      this.held = all.slice();
      return new Int16Array(0);
    }
    this.held = all.slice(last + 1);
    return all.subarray(0, last + 1);
  }

  /** Fin del segmento: el silencio final, recortado a `keepMs`. */
  end(): Int16Array {
    const buf = this.held;
    this.held = new Int16Array(0);
    if (!this.started) {
      // El segmento entero era silencio.
      this.trimmedSamples += buf.length;
      return new Int16Array(0);
    }
    const to = Math.min(buf.length, this.keep);
    this.trimmedSamples += buf.length - to;
    return buf.subarray(0, to);
  }
}

function concat(a: Int16Array, b: Int16Array): Int16Array {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out = new Int16Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

function firstLoud(pcm: Int16Array, th: number): number {
  for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i] ?? 0) > th) return i;
  return -1;
}

function lastLoud(pcm: Int16Array, th: number): number {
  for (let i = pcm.length - 1; i >= 0; i--) if (Math.abs(pcm[i] ?? 0) > th) return i;
  return -1;
}
