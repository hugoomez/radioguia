// De una grabación de sesión a los recursos del plan B2 (plan B §B13; BRIEFING §10.3):
// - `timeline.json` / `fixtures/captions/demo-catedral.json`: `Timeline` (TimelineSchema) con `source: "recorded"`,
//   tiempos relativos al inicio de la grabación (quien reproduce suma su hora actual) y sessionId reescrito;
// - `{es,en,fr,de}.wav`: el audio de cada pista alineado con la línea de tiempo (huecos rellenos de silencio).
import { type Lang, type RealtimeMessage, type Timeline, TimelineSchema } from '@radioguia/contracts';

/** Frecuencia a la que se graban las pistas (la de LiveKit). */
export const REPLAY_SAMPLE_RATE = 48000;
/** Frecuencia de los WAV que se guardan: 24 kHz basta para voz y deja cada minuto en ≈ 2,9 MB (48 kHz: 5,8 MB). */
export const REPLAY_EXPORT_RATE = 24000;

/** Baja la frecuencia por un factor entero promediando grupos de muestras (48 → 24 kHz: de dos en dos). */
export function downsample(pcm: Int16Array, from: number, to: number): Int16Array {
  if (from === to) return pcm;
  const k = from / to;
  if (!Number.isInteger(k) || k < 1) throw new Error(`solo factores enteros (${from} → ${to})`);
  const out = new Int16Array(Math.floor(pcm.length / k));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let j = 0; j < k; j++) sum += pcm[i * k + j] ?? 0;
    out[i] = Math.round(sum / k);
  }
  return out;
}
export const REPLAY_SESSION_ID = 'democatedral';

export interface RecordedMessage {
  /** Hora de pared (ms) de llegada. */
  receivedAt: number;
  message: RealtimeMessage;
}

export interface RecordedChunk {
  /** Hora de pared (ms) de llegada de la trama. */
  t: number;
  pcm: Int16Array;
}

export interface Recording {
  startedAt: number;
  endedAt: number;
  langs: Lang[];
  messages: RecordedMessage[];
  /** Tramas por pista: `es` = guide-mic, el resto tr-{lang}. */
  audio: Partial<Record<Lang, RecordedChunk[]>>;
}

/** Tiempos absolutos del mensaje → relativos a `t0` (los de reloj de pared; `seq` y textos no se tocan). */
export function relativize(m: RealtimeMessage, t0: number): RealtimeMessage {
  const rel = (v: number) => Math.max(0, Math.round(v - t0));
  if (m.type === 'caption') {
    return {
      ...m,
      sessionId: REPLAY_SESSION_ID,
      emittedAtMs: rel(m.emittedAtMs),
      ...(m.srcStartMs !== undefined ? { srcStartMs: rel(m.srcStartMs) } : {}),
      ...(m.srcEndMs !== undefined ? { srcEndMs: rel(m.srcEndMs) } : {}),
      ...(m.audio ? { audio: { ...m.audio, plannedStartMs: rel(m.audio.plannedStartMs) } } : {}),
    };
  }
  if (m.type === 'status') return { ...m, sessionId: REPLAY_SESSION_ID, atMs: rel(m.atMs) };
  if (m.type === 'control') return { ...m, atMs: rel(m.atMs) };
  return m;
}

/**
 * Deja una grabación con las mismas garantías que la línea de tiempo escrita a mano: `seq` de cada idioma desde 0 (el
 * worker los saca del reloj, `seqBase`) y un `status` final `ended` al terminar, que es lo que hace que el *mock*
 * `demo` y el replay del proyector cierren la visita.
 */
export function normalizeTimeline(tl: Timeline): Timeline {
  // Por número original, no por orden de llegada: un final puede llegar después del primer parcial del siguiente.
  const seqs = new Map<string, Set<number>>();
  for (const { message: m } of tl.entries) {
    if (m.type !== 'caption') continue;
    const set = seqs.get(m.lang) ?? new Set<number>();
    seqs.set(m.lang, set.add(m.seq));
  }
  const maps = new Map(
    [...seqs].map(([lang, set]) => [lang, new Map([...set].sort((x, y) => x - y).map((q, i) => [q, i]))]),
  );
  const entries = tl.entries.map((e) => {
    const m = e.message;
    return m.type === 'caption' ? { ...e, message: { ...m, seq: maps.get(m.lang)?.get(m.seq) ?? 0 } } : e;
  });
  const last = [...entries].reverse().find((e) => e.message.type === 'status');
  if (last && last.message.type === 'status' && last.message.state !== 'ended') {
    entries.push({ atMs: tl.durationMs, message: { ...last.message, state: 'ended', atMs: tl.durationMs } });
  }
  return TimelineSchema.parse({ ...tl, entries });
}

export function buildTimeline(rec: Recording, name = 'demo-catedral'): Timeline {
  const t0 = rec.startedAt;
  const entries = rec.messages
    .filter((m) => m.message.type === 'caption' || m.message.type === 'status')
    .map((m) => ({ atMs: Math.max(0, Math.round(m.receivedAt - t0)), message: relativize(m.message, t0) }))
    .sort((a, b) => a.atMs - b.atMs);
  const audio: Partial<Record<Lang, string>> = {};
  for (const lang of rec.langs) if (rec.audio[lang]?.length) audio[lang] = `${lang}.wav`;
  return normalizeTimeline({
    v: 1,
    name,
    durationMs: Math.max(1, Math.round(rec.endedAt - t0)),
    langs: rec.langs,
    recordedAt: new Date(rec.startedAt).toISOString(),
    source: 'recorded',
    audio,
    entries,
  });
}

/**
 * Coloca cada trama en su sitio según su hora de llegada (relativa a `t0`), para que el WAV quede sincronizado con
 * la línea de tiempo; los huecos quedan en silencio. Si dos tramas se solapan (llegan en ráfaga), la segunda va
 * detrás de la primera, salvo que se haya acumulado más de `maxDriftMs` de retraso, en cuyo caso se reajusta.
 */
export function alignAudio(
  chunks: readonly RecordedChunk[],
  t0: number,
  durationMs: number,
  sampleRate = REPLAY_SAMPLE_RATE,
  maxDriftMs = 200,
): Int16Array {
  const out = new Int16Array(Math.ceil((durationMs * sampleRate) / 1000));
  let cursor = 0;
  for (const c of chunks) {
    const ideal = Math.round(((c.t - t0) * sampleRate) / 1000) - c.pcm.length; // la trama terminó al llegar
    if (ideal + c.pcm.length <= 0) continue; // terminó antes del inicio de la grabación
    let at = Math.max(cursor, ideal);
    if (at - ideal > (maxDriftMs * sampleRate) / 1000) at = Math.max(0, ideal);
    // Antes del inicio o después del final de la grabación: fuera.
    if (at < 0 || at >= out.length) continue;
    out.set(c.pcm.subarray(0, Math.max(0, Math.min(c.pcm.length, out.length - at))), at);
    cursor = at + c.pcm.length;
  }
  return out;
}
