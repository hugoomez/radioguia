// Backfill de subtítulos por RPC (BRIEFING §6.5, plan A12 §4): tras conectar o reconectar, pide al traductor los
// finales posteriores a `sinceSeq`. Timeout 3 s; si falla, se sigue sin backfill.
import {
  type BackfillRequest,
  BackfillResponseSchema,
  type CaptionEvent,
  IDENTITY,
  type Lang,
  RPC,
} from '@radioguia/contracts';

export interface RpcCaller {
  performRpc(params: {
    destinationIdentity: string;
    method: string;
    payload: string;
    responseTimeout?: number;
  }): Promise<string>;
}

export const BACKFILL_TIMEOUT_MS = 3000;

export async function fetchBackfill(rpc: RpcCaller, lang: Lang, sinceSeq: number): Promise<CaptionEvent[]> {
  const req: BackfillRequest = { lang, sinceSeq };
  try {
    const raw = await rpc.performRpc({
      destinationIdentity: IDENTITY.translator,
      method: RPC.backfill,
      payload: JSON.stringify(req),
      responseTimeout: BACKFILL_TIMEOUT_MS,
    });
    const parsed = BackfillResponseSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return [];
    return parsed.data.captions.filter((c) => c.kind === 'final' && c.lang === lang && c.seq > sinceSeq);
  } catch {
    return [];
  }
}
