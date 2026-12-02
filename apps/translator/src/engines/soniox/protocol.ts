// Protocolo del WebSocket de tiempo real de Soniox (docs.soniox.com/stt/api-reference/websocket-api, leído el
// 29/11/2026): mensaje de inicio y lectura de respuestas. Sin E/S: lo usa stt.ts y se prueba con fixtures .jsonl.
import type { GlossaryTerm, StartSessionRequest, TargetLang } from '@radioguia/contracts';
import { z } from 'zod';
import type { EngineError, SourceToken, SttTokens, TranslationToken } from '../types';
import { buildContext, type SonioxContext } from './context';

export const SONIOX_END_TOKEN = '<end>';
export const SONIOX_FIN_TOKEN = '<fin>';
/**
 * Fin de turno (docs.soniox.com/stt/rt/endpoint-detection, leído el 2/12/2026): valores que recomienda Soniox para
 * menos retraso. Con 600 ms y nivel 0 partía frases a mitad ("más de 8. Metros" por "ochenta metros"); ver DECISIONS B24.
 */
export const MAX_ENDPOINT_DELAY_MS = 1500;
export const ENDPOINT_LATENCY_LEVEL = 2;
export const ENDPOINT_SENSITIVITY = 0.3;

export interface SonioxStartConfig {
  model: string;
  audio_format: 'pcm_s16le';
  sample_rate: 16000;
  num_channels: 1;
  language_hints: ['es'];
  enable_endpoint_detection: true;
  max_endpoint_delay_ms: number;
  endpoint_latency_adjustment_level: number;
  endpoint_sensitivity: number;
  client_reference_id: string;
  translation?: { type: 'one_way'; target_language: TargetLang };
  context: SonioxContext;
}

export interface StartConfigInput {
  model: string;
  sessionId: string;
  targetLang: TargetLang | null;
  tourContext: StartSessionRequest['tourContext'];
  glossary: readonly Pick<GlossaryTerm, 'term' | 'translations'>[];
  maxEndpointDelayMs?: number;
  endpointLatencyLevel?: number;
  endpointSensitivity?: number;
}

/** Configuración exacta de §8.3. La clave NO va aquí (va en la cabecera Authorization). */
export function buildStartConfig(i: StartConfigInput): SonioxStartConfig {
  const delay = Math.min(3000, Math.max(500, i.maxEndpointDelayMs ?? MAX_ENDPOINT_DELAY_MS));
  return {
    model: i.model,
    audio_format: 'pcm_s16le',
    sample_rate: 16000,
    num_channels: 1,
    language_hints: ['es'],
    enable_endpoint_detection: true,
    max_endpoint_delay_ms: delay,
    endpoint_latency_adjustment_level: i.endpointLatencyLevel ?? ENDPOINT_LATENCY_LEVEL,
    endpoint_sensitivity: i.endpointSensitivity ?? ENDPOINT_SENSITIVITY,
    client_reference_id: `rg_${i.sessionId}_${i.targetLang ?? 'es'}`,
    ...(i.targetLang ? { translation: { type: 'one_way' as const, target_language: i.targetLang } } : {}),
    context: buildContext(i.tourContext, i.glossary, i.targetLang),
  };
}

const TokenSchema = z.object({
  text: z.string(),
  start_ms: z.number().optional(),
  end_ms: z.number().optional(),
  confidence: z.number().optional(),
  is_final: z.boolean().optional(),
  language: z.string().optional(),
  translation_status: z.enum(['none', 'original', 'translation']).optional(),
  source_language: z.string().optional(),
});

const ResponseSchema = z.object({
  tokens: z.array(TokenSchema).default([]),
  final_audio_proc_ms: z.number().optional(),
  total_audio_proc_ms: z.number().optional(),
  finished: z.boolean().optional(),
  error_code: z.number().optional(),
  error_type: z.string().optional(),
  error_message: z.string().optional(),
  type: z.string().optional(),
});

export type SonioxEvent =
  | { kind: 'tokens'; tokens: SttTokens; finalized: boolean; finished: boolean; finalAudioProcMs?: number }
  | { kind: 'error'; error: EngineError }
  | { kind: 'pong' }
  | { kind: 'invalid'; reason: string };

/** Códigos que permiten reabrir el flujo (BRIEFING §8.7): idle, servicio y fin de duración (rotación). */
const RETRYABLE = new Set([408, 413, 500, 503]);

export function engineErrorFrom(code: number | undefined, type: string | undefined, message: string): EngineError {
  return {
    engine: 'soniox',
    code: String(code ?? type ?? 'unknown'),
    message: type ? `${type}: ${message}` : message,
    retryable: code !== undefined && RETRYABLE.has(code),
  };
}

/**
 * Convierte respuestas de Soniox en `SttTokens`. Con estado: recuerda el último `end_ms` para dar tiempos a un token
 * original que llegue sin ellos (no debería pasar). Por `translation_status`:
 *  - `translation` → traducción (sin tiempos);
 *  - `original`, `none` o ausente (flujo `es`) → original. `none` = el guía dijo algo que no se traduce.
 *  - `<end>` final → endpoint; `<fin>` (fin de un `finalize` manual) → endpoint y `finalized`.
 */
export class SonioxParser {
  private lastEndMs = 0;

  parse(raw: string): SonioxEvent {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return { kind: 'invalid', reason: 'JSON no válido' };
    }
    const parsed = ResponseSchema.safeParse(json);
    if (!parsed.success) return { kind: 'invalid', reason: parsed.error.message };
    const r = parsed.data;
    if (r.type === 'pong') return { kind: 'pong' };
    if (r.error_code !== undefined || r.error_type !== undefined) {
      return { kind: 'error', error: engineErrorFrom(r.error_code, r.error_type, r.error_message ?? '') };
    }

    const original: SourceToken[] = [];
    const translation: TranslationToken[] = [];
    let endpoint = false;
    let finalized = false;
    for (const t of r.tokens) {
      const isFinal = t.is_final === true;
      if (t.text === SONIOX_END_TOKEN) {
        if (isFinal) endpoint = true;
        continue;
      }
      if (t.text === SONIOX_FIN_TOKEN) {
        if (isFinal) {
          endpoint = true;
          finalized = true;
        }
        continue;
      }
      if (t.translation_status === 'translation') {
        translation.push({ text: t.text, isFinal });
        continue;
      }
      const startMs = t.start_ms ?? t.end_ms ?? this.lastEndMs;
      const endMs = t.end_ms ?? startMs;
      if (isFinal) this.lastEndMs = Math.max(this.lastEndMs, endMs);
      original.push({ text: t.text, startMs, endMs, isFinal });
    }
    return {
      kind: 'tokens',
      tokens: { original, translation, endpoint },
      finalized,
      finished: r.finished === true,
      ...(r.final_audio_proc_ms !== undefined ? { finalAudioProcMs: r.final_audio_proc_ms } : {}),
    };
  }
}
