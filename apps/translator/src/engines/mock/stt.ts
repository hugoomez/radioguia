// MockStt determinista (plan B §B02.6): lee un guion con tiempos y emite tokens al ritmo del audio recibido.
// El reloj es el audio escrito (muestras / 16), no el reloj de pared: con el mismo audio, los mismos tokens.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { TargetLang } from '@radioguia/contracts';
import { z } from 'zod';
import type {
  EngineError,
  SourceToken,
  SttStreamConfig,
  SttTokens,
  SttTranslateEngine,
  SttTranslateStream,
  TranslationToken,
} from '../types';

const ScriptSchema = z.object({
  durationMs: z.number().int().positive(),
  segments: z
    .array(
      z.object({
        startMs: z.number(),
        endMs: z.number(),
        es: z.string(),
        en: z.string(),
        fr: z.string().optional(),
        de: z.string().optional(),
        it: z.string().optional(),
        pt: z.string().optional(),
      }),
    )
    .min(1),
});
export type MockScript = z.infer<typeof ScriptSchema>;

export const DEFAULT_SCRIPT_PATH = fileURLToPath(
  new URL('../../../test/fixtures/catedral-script.json', import.meta.url),
);

export function loadScript(path = DEFAULT_SCRIPT_PATH): MockScript {
  return ScriptSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
}

/** Retraso del endpoint tras la última palabra del segmento, como el de Soniox (≈ 300 ms de silencio). */
const ENDPOINT_DELAY_MS = 300;

interface Word {
  text: string;
  startMs: number;
  endMs: number;
}

function words(text: string, startMs: number, endMs: number): Word[] {
  const parts = text.split(/\s+/).filter(Boolean);
  const d = (endMs - startMs) / parts.length;
  return parts.map((w, i) => ({
    text: i === 0 ? w : ` ${w}`,
    startMs: Math.round(startMs + i * d),
    endMs: Math.round(startMs + (i + 1) * d),
  }));
}

function translationOf(seg: MockScript['segments'][number], lang: TargetLang): string {
  return seg[lang] ?? `[${lang}] ${seg.en}`;
}

/** Fallo inyectado (pruebas de B11): al llegar a `atAudioMs` de audio, el flujo emite el error y se cae. */
export interface MockSttFault {
  /** null = flujo `es`. */
  targetLang: TargetLang | null;
  atAudioMs: number;
  code: string;
  retryable?: boolean;
  /** En qué apertura de ese flujo (1 = la primera). Por defecto, solo la primera. */
  onOpen?: number;
}

class MockSttStream implements SttTranslateStream {
  private readonly tokenCbs: ((t: SttTokens) => void)[] = [];
  private readonly errorCbs: ((e: EngineError) => void)[] = [];
  private samples = 0;
  private paused = false;
  private closed = false;
  /** Iteración del guion (bucle) y segmento actuales. */
  private loop = 0;
  private segIdx = 0;
  private srcEmitted = 0;
  private trEmitted = 0;

  constructor(
    private readonly script: MockScript,
    private readonly cfg: SttStreamConfig,
    private readonly fault: MockSttFault | null = null,
  ) {}

  on(ev: 'tokens', cb: (t: SttTokens) => void): void;
  on(ev: 'error', cb: (e: EngineError) => void): void;
  on(ev: 'tokens' | 'error', cb: ((t: SttTokens) => void) | ((e: EngineError) => void)): void {
    if (ev === 'tokens') this.tokenCbs.push(cb as (t: SttTokens) => void);
    else this.errorCbs.push(cb as (e: EngineError) => void);
  }

  write(pcm16k: Int16Array): void {
    if (this.closed || this.paused) return;
    this.samples += pcm16k.length;
    const audioMs = (this.samples * 1000) / this.cfg.sampleRate;
    if (this.fault && audioMs >= this.fault.atAudioMs) {
      this.closed = true;
      const e: EngineError = {
        engine: 'mock',
        code: this.fault.code,
        message: `fallo inyectado ${this.fault.code}`,
        retryable: this.fault.retryable ?? true,
      };
      for (const cb of this.errorCbs) cb(e);
      return;
    }
    this.advance(audioMs);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  private advance(nowMs: number): void {
    // Puede haber varios segmentos que cerrar si llega un trozo grande.
    for (;;) {
      const seg = this.script.segments[this.segIdx];
      if (!seg) return;
      const offset = this.loop * this.script.durationMs;
      const src = words(seg.es, seg.startMs + offset, seg.endMs + offset);
      const tr = this.cfg.targetLang
        ? words(translationOf(seg, this.cfg.targetLang), seg.startMs + offset, seg.endMs + offset)
        : [];

      const original: SourceToken[] = [];
      while (this.srcEmitted < src.length && (src[this.srcEmitted]?.endMs ?? Infinity) <= nowMs) {
        const w = src[this.srcEmitted++] as Word;
        original.push({ text: w.text, startMs: w.startMs, endMs: w.endMs, isFinal: true });
      }
      const endpoint = nowMs >= seg.endMs + offset + ENDPOINT_DELAY_MS;
      // La traducción avanza en proporción al original; el resto, al llegar el endpoint.
      const trTarget = endpoint ? tr.length : Math.floor((this.srcEmitted / src.length) * tr.length);
      const translation: TranslationToken[] = [];
      while (this.trEmitted < trTarget) {
        translation.push({ text: (tr[this.trEmitted++] as Word).text, isFinal: true });
      }
      if (original.length > 0 || translation.length > 0 || endpoint) {
        this.emit({ original, translation, endpoint });
      }
      if (!endpoint) return;
      this.srcEmitted = 0;
      this.trEmitted = 0;
      this.segIdx += 1;
      if (this.segIdx >= this.script.segments.length) {
        this.segIdx = 0;
        this.loop += 1;
      }
    }
  }

  private emit(t: SttTokens): void {
    for (const cb of this.tokenCbs) cb(t);
  }
}

export interface MockSttOptions {
  script?: MockScript;
  faults?: MockSttFault[];
}

export class MockSttEngine implements SttTranslateEngine {
  readonly name = 'mock';
  private readonly script: MockScript;
  private readonly faults: MockSttFault[];
  private readonly opens = new Map<string, number>();

  constructor(opts: MockSttOptions = {}) {
    this.script = opts.script ?? loadScript();
    this.faults = opts.faults ?? [];
  }

  async open(cfg: SttStreamConfig): Promise<SttTranslateStream> {
    const key = cfg.targetLang ?? 'es';
    const n = (this.opens.get(key) ?? 0) + 1;
    this.opens.set(key, n);
    const fault = this.faults.find((f) => (f.targetLang ?? 'es') === key && (f.onOpen ?? 1) === n) ?? null;
    return new MockSttStream(this.script, cfg, fault);
  }
}
