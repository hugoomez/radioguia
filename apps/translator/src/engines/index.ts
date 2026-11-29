// Elección de motores por sesión. B02: solo mock; Soniox llega en B04/B05.
import type { StartSessionRequest } from '@radioguia/contracts';
import type { Config } from '../config';
import { MockSttEngine } from './mock/stt';
import { MockTtsEngine } from './mock/tts';
import type { SttTranslateEngine, TtsEngine } from './types';

export interface Engines {
  stt: SttTranslateEngine;
  tts: TtsEngine;
}

/**
 * Si el worker está configurado en `mock` (sin clave de Soniox), manda la configuración: la web pide
 * `soniox-cascade` por defecto y en local no hay clave. Si no, manda lo que pide la sesión.
 */
export function createEngines(
  req: Pick<StartSessionRequest, 'engine' | 'ttsProvider'>,
  config: Pick<Config, 'sttEngine' | 'ttsProvider'>,
): Engines {
  const stt = config.sttEngine === 'mock' ? 'mock' : req.engine;
  const tts = config.ttsProvider === 'mock' ? 'mock' : req.ttsProvider;
  if (stt !== 'mock') throw new Error(`Motor STT "${stt}" aún no implementado (B04); usa STT_ENGINE=mock`);
  if (tts !== 'mock') throw new Error(`Proveedor TTS "${tts}" aún no implementado (B05); usa TTS_PROVIDER=mock`);
  return { stt: new MockSttEngine(), tts: new MockTtsEngine() };
}
