// Caos (plan A12/A15): una vez por minuto, una fracción de los bots se corta y vuelve a entrar. La mitad de los
// cortes son "abruptos" (el bot se desconecta) y la otra mitad los fuerza el servidor (`removeParticipant`).
import { roomName } from '@radioguia/contracts';
import { RoomServiceClient } from 'livekit-server-sdk';

export interface ChaosTarget {
  readonly connected: boolean;
  chaosCycle(remove?: (identity: string) => Promise<void>): Promise<void>;
}

/** Elige `ceil(fraction × n)` bots conectados al azar (Fisher–Yates parcial con `random` inyectable). */
export function pickVictims<T extends ChaosTarget>(bots: T[], fraction: number, random = Math.random): T[] {
  const pool = bots.filter((b) => b.connected);
  const k = Math.min(pool.length, Math.ceil(fraction * bots.length));
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j] as T, pool[i] as T];
  }
  return pool.slice(0, k);
}

export function createRemover(sessionId: string | null): ((identity: string) => Promise<void>) | undefined {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!sessionId || !url || !key || !secret) return undefined;
  const svc = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret);
  return (identity) => svc.removeParticipant(roomName(sessionId), identity);
}

/** Lanza un ciclo de caos cada `everyMs` hasta `untilMs` (epoch). Devuelve una función para pararlo. */
export function startChaos<T extends ChaosTarget>(
  bots: T[],
  opts: { fraction: number; everyMs?: number; untilMs: number; remove?: (identity: string) => Promise<void> },
): () => void {
  if (opts.fraction <= 0) return () => {};
  let n = 0;
  const timer = setInterval(() => {
    if (Date.now() > opts.untilMs - 15_000) return; // deja tiempo para recuperarse antes del final
    for (const bot of pickVictims(bots, opts.fraction)) {
      n += 1;
      const useServer = n % 2 === 0 && opts.remove;
      // Cada víctima en un instante distinto del minuto, como en la vida real.
      setTimeout(() => void bot.chaosCycle(useServer ? opts.remove : undefined), Math.random() * 20_000);
    }
  }, opts.everyMs ?? 60_000);
  return () => clearInterval(timer);
}
