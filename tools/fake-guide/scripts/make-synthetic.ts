// Genera fixtures/audio/synthetic-voice-60s.wav (16 kHz mono). Uso: pnpm --filter @radioguia/fake-guide make:synthetic
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { syntheticVoice } from '../src/synthetic';
import { encodeWav } from '../src/wav';

const out = fileURLToPath(new URL('../../../fixtures/audio/synthetic-voice-60s.wav', import.meta.url));
writeFileSync(out, encodeWav(syntheticVoice(60, 16000), 16000));
console.log(`escrito ${out}`);
