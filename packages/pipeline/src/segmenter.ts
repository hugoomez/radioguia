// Segmentador (BRIEFING §8.4): de tokens de Soniox a "trozos pronunciables". Lógica pura con reloj inyectable.
//
// Por idioma mantiene `finalText` (tokens finales aún no cortados), `partialText` (no finales; se reemplazan en
// cada respuesta, solo para subtítulos) y `srcSpan` (min start_ms / max end_ms de los tokens ORIGINALES finales
// recibidos desde el último corte). Reglas de corte, la primera que se cumpla:
//   1 sentence  finalText termina en . ! ? … (también ¿…? y ¡…!, y con comillas o paréntesis de cierre detrás)
//   2 endpoint  token final de fin de turno (<end>) o `endpoint: true` del motor
//   3 clause    finalText termina en , ; : y tiene ≥ 40 caracteres
//   4 length    finalText supera 120 caracteres → se corta en el último espacio
//   5 silence   700 ms sin tokens finales nuevos con finalText no vacío (se evalúa en tick())
//   6 flush     flush() del guía, pausa o fin de sesión
// Los cortes se evalúan token a token, así que una respuesta con "Hola. Bienvenidos" corta tras "Hola.".
// Texto con menos de 2 caracteres alfanuméricos se descarta (ruido). Parciales: como máximo uno cada 120 ms.
import type { Lang, SourceToken, SpeakableSegment, TranslationToken } from '@radioguia/contracts';

export const SEGMENTER = {
  clauseMinChars: 40,
  maxChars: 120,
  silenceMs: 700,
  partialThrottleMs: 120,
  minAlnum: 2,
  endToken: '<end>',
} as const;

export type FlushReason = SpeakableSegment['flushReason'];

/** Un segmento cortado. Para idiomas destino es exactamente un `SpeakableSegment`. */
export type Segment<L extends Lang = Lang> = Omit<SpeakableSegment, 'lang'> & { lang: L };

export interface PartialCaption<L extends Lang = Lang> {
  lang: L;
  seq: number;
  text: string;
  srcStartWallMs: number | null;
  srcEndWallMs: number | null;
}

export interface SegmenterTokens {
  original: readonly SourceToken[];
  translation: readonly TranslationToken[];
  /** Fin de turno detectado por el motor (equivale a un token `<end>`). */
  endpoint?: boolean;
}

export interface SegmenterOptions<L extends Lang = Lang> {
  lang: L;
  now: () => number;
  uplinkMs: number;
  /** Hora de pared de la primera muestra enviada al flujo (BRIEFING §8.2); puede no conocerse aún. */
  streamStartWallMs: number | (() => number | null);
  /**
   * De dónde sale el texto: `translation` en los flujos destino; `original` en el flujo `es`
   * (subtítulos en español, mismas reglas, sin TTS).
   */
  textFrom?: 'translation' | 'original';
  onPartial?: (p: PartialCaption<L>) => void;
  onSegment: (s: Segment<L>) => void;
  /** Umbrales distintos de los de §8.4 (para el ajuste de B15). Por defecto, `SEGMENTER`. */
  thresholds?: Partial<Pick<typeof SEGMENTER, 'clauseMinChars' | 'maxChars' | 'silenceMs' | 'partialThrottleMs'>>;
  /** Primer `seq` (0 por defecto). El worker lo saca del reloj para que siga creciendo tras un reinicio. */
  firstSeq?: number;
}

export interface Segmenter {
  push(tokens: SegmenterTokens): void;
  /** Temporizador (cada 100 ms): regla de silencio y parciales pendientes por el throttle. */
  tick(): void;
  flush(reason?: FlushReason): void;
  /** `seq` del segmento abierto. */
  readonly seq: number;
}

const SENTENCE_END = /[.!?…][\s"'»”’)\]]*$/u;
const CLAUSE_END = /[,;:][\s"'»”’)\]]*$/u;

export function alnumCount(text: string): number {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

function isEndToken(text: string): boolean {
  return text.trim() === SEGMENTER.endToken;
}

export function createSegmenter<L extends Lang>(opts: SegmenterOptions<L>): Segmenter {
  const textFrom = opts.textFrom ?? 'translation';
  const T = { ...SEGMENTER, ...opts.thresholds };
  let seq = opts.firstSeq ?? 0;
  let finalText = '';
  let partialText = '';
  let spanStart: number | null = null;
  let spanEnd: number | null = null;
  /** Último final conocido del original: se usa si se corta un segmento sin originales propios. */
  let lastSrcEnd: number | null = null;
  let lastFinalAt: number | null = null;
  let lastPartialAt = Number.NEGATIVE_INFINITY;
  let lastPartialText = '';
  let partialPending = false;

  const streamStart = (): number | null =>
    typeof opts.streamStartWallMs === 'function' ? opts.streamStartWallMs() : opts.streamStartWallMs;

  /** ms del flujo → reloj de pared: se recibió en start + t; el guía lo dijo UPLINK_MS antes. */
  const wall = (t: number | null): number | null => {
    const s = streamStart();
    return s === null || t === null ? null : Math.round(s + t - opts.uplinkMs);
  };

  const addSpan = (tok: SourceToken): void => {
    spanStart = spanStart === null ? tok.startMs : Math.min(spanStart, tok.startMs);
    spanEnd = spanEnd === null ? tok.endMs : Math.max(spanEnd, tok.endMs);
    lastSrcEnd = lastSrcEnd === null ? tok.endMs : Math.max(lastSrcEnd, tok.endMs);
  };

  const openText = (): string => (finalText + partialText).trim();

  const emitPartial = (force = false): void => {
    const text = openText();
    if (!opts.onPartial || alnumCount(text) === 0 || text === lastPartialText) {
      partialPending = false;
      return;
    }
    const now = opts.now();
    if (!force && now - lastPartialAt < T.partialThrottleMs) {
      partialPending = true;
      return;
    }
    partialPending = false;
    lastPartialAt = now;
    lastPartialText = text;
    opts.onPartial({ lang: opts.lang, seq, text, srcStartWallMs: wall(spanStart), srcEndWallMs: wall(spanEnd) });
  };

  /** Corta `text` como segmento (o lo descarta si es ruido) y reinicia el tramo del original. */
  const cut = (text: string, reason: FlushReason): void => {
    const trimmed = text.trim();
    const start = spanStart ?? lastSrcEnd;
    const end = spanEnd ?? lastSrcEnd;
    spanStart = null;
    spanEnd = null;
    lastPartialText = '';
    if (alnumCount(trimmed) < SEGMENTER.minAlnum) return;
    const createdAtMs = opts.now();
    opts.onSegment({
      lang: opts.lang,
      seq,
      text: trimmed,
      srcStartWallMs: wall(start) ?? createdAtMs,
      srcEndWallMs: wall(end) ?? createdAtMs,
      createdAtMs,
      flushReason: reason,
    });
    seq += 1;
  };

  /** Reglas 1, 3 y 4 sobre `finalText` (tras cada token final). */
  const checkText = (): void => {
    for (;;) {
      const t = finalText.trimEnd();
      if (t.length === 0) return;
      if (SENTENCE_END.test(t)) {
        finalText = '';
        cut(t, 'sentence');
        return;
      }
      if (CLAUSE_END.test(t) && t.trim().length >= T.clauseMinChars) {
        finalText = '';
        cut(t, 'clause');
        return;
      }
      const s = t.trimStart();
      if (s.length <= T.maxChars) return;
      const space = s.lastIndexOf(' ', T.maxChars);
      const at = space > 0 ? space : T.maxChars;
      finalText = s.slice(at).trimStart();
      cut(s.slice(0, at), 'length');
      // Lo que queda puede volver a superar el límite (o terminar en punto): se vuelve a mirar.
    }
  };

  const push = (tokens: SegmenterTokens): void => {
    let endpoint = tokens.endpoint === true;
    let gotFinal = false;
    let pending = '';
    const text = textFrom === 'original' ? tokens.original : tokens.translation;

    // El tramo del original se actualiza con todos los originales finales de la respuesta.
    for (const tok of tokens.original) {
      if (isEndToken(tok.text)) {
        if (tok.isFinal) endpoint = true;
        continue;
      }
      if (tok.isFinal) addSpan(tok);
    }

    for (const tok of text) {
      if (isEndToken(tok.text)) {
        if (tok.isFinal) endpoint = true;
        continue;
      }
      if (!tok.isFinal) {
        pending += tok.text;
        continue;
      }
      finalText += tok.text;
      gotFinal = true;
      checkText();
    }
    partialText = pending;
    if (gotFinal) lastFinalAt = opts.now();

    if (endpoint && finalText.trim().length > 0) {
      const t = finalText;
      finalText = '';
      cut(t, 'endpoint');
    }
    emitPartial();
  };

  const tick = (): void => {
    if (finalText.trim().length > 0 && lastFinalAt !== null && opts.now() - lastFinalAt >= T.silenceMs) {
      const t = finalText;
      finalText = '';
      cut(t, 'silence');
      emitPartial(true);
      return;
    }
    if (partialPending) emitPartial();
  };

  const flush = (reason: FlushReason = 'flush'): void => {
    if (finalText.trim().length === 0) return;
    const t = finalText;
    finalText = '';
    cut(t, reason);
    emitPartial(true);
  };

  return {
    push,
    tick,
    flush,
    get seq() {
      return seq;
    },
  };
}
