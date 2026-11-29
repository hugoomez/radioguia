// Elección de motores por sesión. STT: mock o Soniox (B04). TTS: mock; Soniox TTS llega en B05.
import { fileURLToPath } from 'node:url';
import type { StartSessionRequest } from '@radioguia/contracts';
import type { Config } from '../config';
import { MockSttEngine } from './mock/stt';
import { MockTtsEngine } from './mock/tts';
import { SonioxSttEngine } from './soniox/stt';
import type { SttTranslateEngine, TtsEngine } from './types';

export interface Engines {
  stt: SttTranslateEngine;
  tts: TtsEngine;
}

export interface EngineHooks {
  onSttTokenLatency?: (stream: string, ms: number) => void;
}

const RECORD_DIR = fileURLToPath(new URL('../../test/fixtures/soniox/recorded/', import.meta.url));

/**
 * Si el worker está configurado en `mock` (sin clave de Soniox), manda la configuración: la web pide
 * `soniox-cascade` por defecto y en local no hay clave. Si no, manda lo que pide la sesión.
 */
export function createEngines(
  req: Pick<StartSessionRequest, 'engine' | 'ttsProvider' | 'sessionId'>,
  config: Pick<Config, 'sttEngine' | 'ttsProvider' | 'soniox' | 'sonioxRecord'>,
  hooks: EngineHooks = {},
): Engines {
  const sttName = config.sttEngine === 'mock' ? 'mock' : req.engine;
  const ttsName = config.ttsProvider === 'mock' ? 'mock' : req.ttsProvider;

  let stt: SttTranslateEngine;
  if (sttName === 'mock') {
    stt = new MockSttEngine();
  } else if (sttName === 'soniox-cascade') {
    if (!config.soniox.apiKey) throw new Error('STT soniox-cascade sin SONIOX_API_KEY; usa STT_ENGINE=mock');
    stt = new SonioxSttEngine({
      apiKey: config.soniox.apiKey,
      wsUrl: config.soniox.sttWsUrl,
      model: config.soniox.sttModel,
      sessionId: req.sessionId,
      recordDir: config.sonioxRecord ? RECORD_DIR : undefined,
      ...(hooks.onSttTokenLatency ? { onTokenLatency: hooks.onSttTokenLatency } : {}),
    });
  } else {
    throw new Error(`Motor STT "${sttName}" no implementado (gemini-live es B18); usa STT_ENGINE=mock`);
  }

  if (ttsName !== 'mock') {
    throw new Error(`Proveedor TTS "${ttsName}" aún no implementado (B05); usa TTS_PROVIDER=mock`);
  }
  return { stt, tts: new MockTtsEngine() };
}
