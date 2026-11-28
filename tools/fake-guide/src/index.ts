/** Publica un WAV como si fuera el guía (guide-mic). Dueño: A. CLI en src/main.ts. */
export const packageName = '@radioguia/fake-guide' as const;
export { syntheticVoice } from './synthetic';
export { encodeWav, type Pcm, readWav } from './wav';
