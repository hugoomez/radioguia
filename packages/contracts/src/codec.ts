// packages/contracts/src/codec.ts — codificación de los mensajes de datos de LiveKit (BRIEFING §6.4)
import { RealtimeMessageSchema } from './realtime';
import type { RealtimeMessage } from './realtime-types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** JSON UTF-8 listo para `publishData`. No valida: valida antes de llamar si el mensaje no viene tipado. */
export function encodeMessage(msg: RealtimeMessage): Uint8Array {
  return encoder.encode(JSON.stringify(msg));
}

/** Decodifica y valida. Devuelve `null` (sin lanzar) si no es JSON o no cumple `RealtimeMessageSchema`. */
export function decodeMessage(bytes: Uint8Array): RealtimeMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(decoder.decode(bytes));
  } catch {
    return null;
  }
  const parsed = RealtimeMessageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
