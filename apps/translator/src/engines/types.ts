// Interfaces de los motores de IA (plan B §B02.5). Los motores reales (Soniox, B04/B05) y los mock las implementan.
import type { GlossaryTerm, Lang, SourceToken, TargetLang, TranslationToken } from '@radioguia/contracts';

export type { SourceToken, TranslationToken };

/** Un trozo de tokens recibido de un flujo de STT (+ traducción si el flujo tiene idioma destino). */
export interface SttTokens {
  original: SourceToken[];
  translation: TranslationToken[];
  /** true cuando el motor detecta el final de un enunciado (endpoint). */
  endpoint: boolean;
}

export interface EngineError {
  engine: string;
  code: string;
  message: string;
  /** true si el flujo se puede volver a abrir. */
  retryable: boolean;
}

export interface SttStreamConfig {
  /** `null` = solo transcripción en español (flujo `es`); si no, traducción one_way a ese idioma. */
  targetLang: TargetLang | null;
  sampleRate: 16000;
  glossary: readonly GlossaryTerm[];
  context: { title: string; description: string; city: string };
}

/** Un flujo de Soniox (es o un destino). */
export interface SttTranslateStream {
  write(pcm16k: Int16Array): void;
  pause(): void;
  resume(): void;
  close(): Promise<void>;
  on(ev: 'tokens', cb: (t: SttTokens) => void): void;
  on(ev: 'error', cb: (e: EngineError) => void): void;
}

export interface SttTranslateEngine {
  readonly name: string;
  open(cfg: SttStreamConfig): Promise<SttTranslateStream>;
}

export interface TtsOptions {
  /** Idioma de la voz. Normalmente un destino; `es` solo para generar audio de prueba (B08). */
  lang: Lang;
  voice: string;
  speed: number;
  signal?: AbortSignal;
}

export interface TtsEngine {
  readonly name: string;
  /** Frecuencia de las muestras que devuelve `synthesize` (mono, pcm_s16le). */
  readonly sampleRate: number;
  synthesize(text: string, opts: TtsOptions): AsyncIterable<Int16Array>;
  warm(lang: Lang): Promise<void>;
}
