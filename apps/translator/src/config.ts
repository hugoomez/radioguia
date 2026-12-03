// Configuración del worker (BRIEFING §13.2), validada con Zod al arrancar.
// Sin SONIOX_API_KEY, STT_ENGINE y TTS_PROVIDER pasan a `mock` por defecto.

import { EngineSchema, TtsProviderSchema } from '@radioguia/contracts';
import { SEGMENTER } from '@radioguia/pipeline';
import { z } from 'zod';
import { ENDPOINT_LATENCY_LEVEL, ENDPOINT_SENSITIVITY, MAX_ENDPOINT_DELAY_MS } from './engines/soniox/protocol';

/** Secreto de desarrollo, igual que el del mock-translator. Prohibido en producción. */
export const DEV_WORKER_SECRET = 'dev-worker-secret-not-real';

// Las variables vacías (`FOO=` en .env) cuentan como no definidas.
const opt = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());

const EnvSchema = z.object({
  NODE_ENV: opt(z.enum(['development', 'test', 'production'])),
  PORT: opt(z.coerce.number().int().min(1).max(65535)),
  HOST: opt(z.string()),
  LOG_LEVEL: opt(z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])),
  WORKER_VERSION: opt(z.string()),
  FLY_MACHINE_VERSION: opt(z.string()),
  WORKER_SHARED_SECRET: opt(z.string().min(16, 'debe tener al menos 16 caracteres (openssl rand -hex 32)')),
  LIVEKIT_URL: opt(z.string()),
  SONIOX_API_KEY: opt(z.string()),
  SONIOX_WS_URL: opt(z.url()),
  SONIOX_TTS_WS_URL: opt(z.url()),
  SONIOX_STT_MODEL: opt(z.string()),
  SONIOX_TTS_MODEL: opt(z.string()),
  SONIOX_TTS_MAX_CONCURRENT: opt(z.coerce.number().int().min(1).max(50)),
  DEFAULT_TTS_VOICE: opt(z.string()),
  STT_ENGINE: opt(EngineSchema),
  TTS_PROVIDER: opt(TtsProviderSchema),
  CARTESIA_API_KEY: opt(z.string()),
  GEMINI_API_KEY: opt(z.string()),
  UPLINK_MS: opt(z.coerce.number().int().min(0).max(2000)),
  AI_DAILY_BUDGET_USD: opt(z.coerce.number().min(0)),
  CONDENSE_LLM: opt(z.enum(['on', 'off'])),
  SENTRY_DSN: opt(z.string()),
  SONIOX_RECORD: opt(z.enum(['0', '1'])),
  // Ajuste del retraso (B15, BRIEFING §8.5): sin ellas, los valores de §8.4.
  STT_MAX_ENDPOINT_DELAY_MS: opt(z.coerce.number().int().min(500).max(3000)),
  STT_ENDPOINT_LATENCY_LEVEL: opt(z.coerce.number().int().min(0).max(3)),
  STT_ENDPOINT_SENSITIVITY: opt(z.coerce.number().min(-1).max(1)),
  SEGMENTER_CLAUSE_MIN_CHARS: opt(z.coerce.number().int().min(10).max(120)),
  SEGMENTER_MAX_CHARS: opt(z.coerce.number().int().min(40).max(300)),
  SEGMENTER_SILENCE_MS: opt(z.coerce.number().int().min(200).max(3000)),
});

export interface Tuning {
  maxEndpointDelayMs: number;
  endpointLatencyLevel: number;
  endpointSensitivity: number;
  segmenter: { clauseMinChars: number; maxChars: number; silenceMs: number };
}

export interface Config {
  env: 'development' | 'test' | 'production';
  port: number;
  host: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  version: string;
  workerSecret: string;
  /** true si se usa el secreto de desarrollo (solo local). */
  devSecret: boolean;
  livekitUrl: string | undefined;
  soniox: {
    apiKey: string | undefined;
    sttWsUrl: string;
    ttsWsUrl: string;
    sttModel: string;
    ttsModel: string;
    /** Síntesis TTS simultáneas del proceso (límite de Soniox por organización). */
    ttsMaxConcurrent?: number;
  };
  defaultTtsVoice: string | undefined;
  sttEngine: z.infer<typeof EngineSchema>;
  ttsProvider: z.infer<typeof TtsProviderSchema>;
  cartesiaApiKey: string | undefined;
  geminiApiKey: string | undefined;
  uplinkMs: number;
  aiDailyBudgetUsd: number;
  condenseLlm: boolean;
  sentryDsn: string | undefined;
  /** `SONIOX_RECORD=1`: graba las respuestas de Soniox en test/fixtures/soniox/recorded (solo en local). */
  sonioxRecord: boolean;
  /** Ajuste del retraso (B15). Lo que no se fija usa los valores por defecto de §8.4. */
  tuning: Tuning;
}

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      `Configuración del worker no válida:\n${problems.map((p) => `  - ${p}`).join('\n')}\nVer .env.example y docs/BRIEFING.md §13.2.`,
    );
    this.name = 'ConfigError';
  }
}

export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || '(entorno)'}: ${i.message}`));
  }
  const e = parsed.data;
  const env = e.NODE_ENV ?? 'development';
  const problems: string[] = [];

  const hasSoniox = Boolean(e.SONIOX_API_KEY);
  const sttEngine = e.STT_ENGINE ?? (hasSoniox ? 'soniox-cascade' : 'mock');
  const ttsProvider = e.TTS_PROVIDER ?? (hasSoniox ? 'soniox' : 'mock');

  if (!e.WORKER_SHARED_SECRET && env === 'production') {
    problems.push('WORKER_SHARED_SECRET: obligatorio en producción (fly secrets set, lo hace un humano)');
  }
  if (sttEngine === 'soniox-cascade' && !hasSoniox) {
    problems.push('SONIOX_API_KEY: obligatoria con STT_ENGINE=soniox-cascade (o usa STT_ENGINE=mock)');
  }
  if (ttsProvider === 'soniox' && !hasSoniox) {
    problems.push('SONIOX_API_KEY: obligatoria con TTS_PROVIDER=soniox (o usa TTS_PROVIDER=mock)');
  }
  if (ttsProvider === 'cartesia' && !e.CARTESIA_API_KEY) {
    problems.push('CARTESIA_API_KEY: obligatoria con TTS_PROVIDER=cartesia');
  }
  if (sttEngine === 'gemini-live' && !e.GEMINI_API_KEY) {
    problems.push('GEMINI_API_KEY: obligatoria con STT_ENGINE=gemini-live');
  }
  if (problems.length > 0) throw new ConfigError(problems);

  return {
    env,
    port: e.PORT ?? 8787,
    host: e.HOST ?? '0.0.0.0',
    logLevel: e.LOG_LEVEL ?? (env === 'test' ? 'silent' : 'info'),
    version: e.WORKER_VERSION ?? e.FLY_MACHINE_VERSION ?? 'dev',
    workerSecret: e.WORKER_SHARED_SECRET ?? DEV_WORKER_SECRET,
    devSecret: !e.WORKER_SHARED_SECRET,
    livekitUrl: e.LIVEKIT_URL,
    soniox: {
      apiKey: e.SONIOX_API_KEY,
      sttWsUrl: e.SONIOX_WS_URL ?? 'wss://stt-rt.soniox.com/transcribe-websocket',
      ttsWsUrl: e.SONIOX_TTS_WS_URL ?? 'wss://tts-rt.soniox.com/tts-websocket',
      sttModel: e.SONIOX_STT_MODEL ?? 'stt-rt-v6',
      ttsModel: e.SONIOX_TTS_MODEL ?? 'tts-rt-v2',
      ttsMaxConcurrent: e.SONIOX_TTS_MAX_CONCURRENT ?? 4,
    },
    defaultTtsVoice: e.DEFAULT_TTS_VOICE,
    sttEngine,
    ttsProvider,
    cartesiaApiKey: e.CARTESIA_API_KEY,
    geminiApiKey: e.GEMINI_API_KEY,
    uplinkMs: e.UPLINK_MS ?? 120,
    aiDailyBudgetUsd: e.AI_DAILY_BUDGET_USD ?? 20,
    condenseLlm: e.CONDENSE_LLM === 'on',
    sentryDsn: e.SENTRY_DSN,
    sonioxRecord: e.SONIOX_RECORD === '1',
    tuning: {
      maxEndpointDelayMs: e.STT_MAX_ENDPOINT_DELAY_MS ?? MAX_ENDPOINT_DELAY_MS,
      endpointLatencyLevel: e.STT_ENDPOINT_LATENCY_LEVEL ?? ENDPOINT_LATENCY_LEVEL,
      endpointSensitivity: e.STT_ENDPOINT_SENSITIVITY ?? ENDPOINT_SENSITIVITY,
      segmenter: {
        clauseMinChars: e.SEGMENTER_CLAUSE_MIN_CHARS ?? SEGMENTER.clauseMinChars,
        maxChars: e.SEGMENTER_MAX_CHARS ?? SEGMENTER.maxChars,
        silenceMs: e.SEGMENTER_SILENCE_MS ?? SEGMENTER.silenceMs,
      },
    },
  };
}
