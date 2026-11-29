// Precalentado (BRIEFING §10.1; plan B §B06): abre la conexión TTS de cada idioma y sintetiza una frase corta que
// se descarta (no suena en la pista), para que el primer segmento real no pague la conexión ni el primer TTFB.
// Los flujos de STT ya se abren al unirse a la sala (LiveKitIo.connect).
import type { TargetLang } from '@radioguia/contracts';
import type { TtsEngine } from '../engines/types';

export const PREWARM_TEXT = 'Ok.';
export const PREWARM_TIMEOUT_MS = 5000;

export interface PrewarmResult {
  lang: TargetLang;
  ok: boolean;
  ms: number;
  /** Audio generado (y descartado), para el coste del precalentado. */
  audioMs: number;
  error?: string;
}

export async function prewarmTts(
  tts: TtsEngine,
  langs: readonly TargetLang[],
  voiceOf: (lang: TargetLang) => string,
  opts: { timeoutMs?: number; now?: () => number } = {},
): Promise<PrewarmResult[]> {
  const now = opts.now ?? Date.now;
  return Promise.all(
    langs.map(async (lang): Promise<PrewarmResult> => {
      const t0 = now();
      let samples = 0;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? PREWARM_TIMEOUT_MS);
      try {
        await tts.warm(lang);
        // Se consume y se descarta: el audio no va a la pista.
        for await (const chunk of tts.synthesize(PREWARM_TEXT, {
          lang,
          voice: voiceOf(lang),
          speed: 1,
          signal: ctrl.signal,
        })) {
          if (ctrl.signal.aborted) break;
          samples += chunk.length;
        }
        const audioMs = Math.round((samples * 1000) / tts.sampleRate);
        if (ctrl.signal.aborted) return { lang, ok: false, ms: now() - t0, audioMs, error: 'timeout' };
        return { lang, ok: true, ms: now() - t0, audioMs };
      } catch (err) {
        return { lang, ok: false, ms: now() - t0, audioMs: 0, error: (err as Error).message };
      } finally {
        clearTimeout(timer);
      }
    }),
  );
}
