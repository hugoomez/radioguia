// Re-muestreo mono s16 (BRIEFING §8.6): el TTS de Soniox da 24 kHz y las pistas tr-{lang} van a 48 kHz.
// Envuelve `AudioResampler` de rtc-node (calidad MEDIUM). Con la misma frecuencia de entrada y salida no hace nada.
import { AudioFrame, AudioResampler, AudioResamplerQuality } from '@livekit/rtc-node';

export interface Resampler {
  readonly inputRate: number;
  readonly outputRate: number;
  push(pcm: Int16Array): Int16Array[];
  /** Vacía lo que el filtro tenga retenido (al final de cada segmento). */
  flush(): Int16Array[];
  close(): void;
}

class PassThrough implements Resampler {
  constructor(
    readonly inputRate: number,
    readonly outputRate: number,
  ) {}
  push(pcm: Int16Array): Int16Array[] {
    return pcm.length > 0 ? [pcm] : [];
  }
  flush(): Int16Array[] {
    return [];
  }
  close(): void {}
}

class RtcResampler implements Resampler {
  private readonly rs: AudioResampler;

  constructor(
    readonly inputRate: number,
    readonly outputRate: number,
  ) {
    this.rs = new AudioResampler(inputRate, outputRate, 1, AudioResamplerQuality.MEDIUM);
  }

  push(pcm: Int16Array): Int16Array[] {
    if (pcm.length === 0) return [];
    return this.rs.push(new AudioFrame(pcm, this.inputRate, 1, pcm.length)).map((f) => f.data);
  }

  flush(): Int16Array[] {
    return this.rs.flush().map((f) => f.data);
  }

  close(): void {
    this.rs.close();
  }
}

export function createResampler(inputRate: number, outputRate: number): Resampler {
  return inputRate === outputRate ? new PassThrough(inputRate, outputRate) : new RtcResampler(inputRate, outputRate);
}

/** Bytes pcm_s16le → Int16Array. Si llega un número impar de bytes, el último se guarda para el siguiente trozo. */
export class S16leDecoder {
  private carry: Buffer | null = null;

  decode(bytes: Buffer): Int16Array {
    let buf = bytes;
    if (this.carry) {
      buf = Buffer.concat([this.carry, bytes]);
      this.carry = null;
    }
    if (buf.length % 2 === 1) {
      this.carry = buf.subarray(buf.length - 1);
      buf = buf.subarray(0, buf.length - 1);
    }
    const out = new Int16Array(buf.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2);
    return out;
  }
}
