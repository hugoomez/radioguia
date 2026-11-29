// RPC del traductor (BRIEFING §6.5):
// - `rg.captions.backfill` { lang, sinceSeq } → { captions }: los finales de ese idioma con seq > sinceSeq (máx. 50,
//   en orden), validados con `BackfillResponseSchema`. Lo usa el oyente al conectar o reconectar (A12).
// - `rg.ping` → { workerNowMs }: sincronía de reloj (el cliente se queda con la muestra de menor RTT).
import { type Room, RpcError, type RpcInvocationData } from '@livekit/rtc-node';
import {
  type BackfillRequest,
  BackfillRequestSchema,
  BackfillResponseSchema,
  type CaptionEvent,
  LIMITS,
  type PingResponse,
  RPC,
} from '@radioguia/contracts';

/** Código de error de aplicación para peticiones mal formadas (rtc-node reserva < 1500 para los suyos). */
export const RPC_BAD_REQUEST = 1500;

export interface RpcHandlers {
  backfill(req: BackfillRequest): CaptionEvent[];
  now?: () => number;
}

export function handleBackfill(payload: string, handlers: RpcHandlers): string {
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    throw new RpcError(RPC_BAD_REQUEST, 'payload no es JSON');
  }
  const req = BackfillRequestSchema.safeParse(raw);
  if (!req.success) throw new RpcError(RPC_BAD_REQUEST, 'BackfillRequest no válido');
  const captions = handlers
    .backfill(req.data)
    .filter((c) => c.kind === 'final' && c.lang === req.data.lang && c.seq > req.data.sinceSeq)
    .sort((a, b) => a.seq - b.seq)
    .slice(-LIMITS.backfillMaxSegments);
  // Si algo no valida (no debería), mejor un error que una respuesta que el cliente descarte entera.
  return JSON.stringify(BackfillResponseSchema.parse({ captions }));
}

export function handlePing(now: () => number = Date.now): string {
  const res: PingResponse = { workerNowMs: now() };
  return JSON.stringify(res);
}

export function registerRpc(room: Room, handlers: RpcHandlers): () => void {
  const lp = room.localParticipant;
  if (!lp) return () => undefined;
  lp.registerRpcMethod(RPC.backfill, async (data: RpcInvocationData) => handleBackfill(data.payload, handlers));
  lp.registerRpcMethod(RPC.ping, async () => handlePing(handlers.now));
  return () => {
    lp.unregisterRpcMethod(RPC.backfill);
    lp.unregisterRpcMethod(RPC.ping);
  };
}
