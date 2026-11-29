// Sincronía de reloj con el worker (BRIEFING §6.5, plan A12 §5): 5 `rg.ping`, la muestra de menor RTT gana:
// offset = workerNowMs − (t0 + rtt/2). Hora local de un instante del worker = workerMs − offset.
import { IDENTITY, PingResponseSchema, RPC } from '@radioguia/contracts';
import type { RpcCaller } from './backfill';

export const PING_SAMPLES = 5;
export const PING_TIMEOUT_MS = 2000;
export const CLOCK_RESYNC_MS = 60_000;

export interface ClockSample {
  offsetMs: number;
  rttMs: number;
}

export async function measureOffset(
  rpc: RpcCaller,
  now: () => number = () => Date.now(),
  samples = PING_SAMPLES,
): Promise<ClockSample | null> {
  let best: ClockSample | null = null;
  for (let i = 0; i < samples; i++) {
    const t0 = now();
    try {
      const raw = await rpc.performRpc({
        destinationIdentity: IDENTITY.translator,
        method: RPC.ping,
        payload: '{}',
        responseTimeout: PING_TIMEOUT_MS,
      });
      const t1 = now();
      const parsed = PingResponseSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) continue;
      const rttMs = t1 - t0;
      const offsetMs = parsed.data.workerNowMs - (t0 + rttMs / 2);
      if (!best || rttMs < best.rttMs) best = { offsetMs, rttMs };
    } catch {
      // muestra perdida
    }
  }
  return best;
}
