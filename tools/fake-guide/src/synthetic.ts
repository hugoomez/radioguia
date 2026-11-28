// Señal sintética "tipo voz" (NO es habla real): ráfagas de 120–250 ms de ruido rosa filtrado con pausas.
// Sirve para probar transporte (LiveKit, VU, VAD por energía), no STT.

/** Generador determinista (mismo fichero en cada ejecución). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function syntheticVoice(seconds: number, sampleRate = 16000, seed = 42): Int16Array {
  const rand = lcg(seed);
  const out = new Int16Array(Math.round(seconds * sampleRate));
  // Ruido rosa (Paul Kellet, versión económica) + paso bajo de un polo.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let lp = 0;
  let i = 0;
  while (i < out.length) {
    const inPhrase = rand() > 0.12;
    const burst = Math.round((0.12 + rand() * 0.13) * sampleRate);
    const gap = Math.round((inPhrase ? 0.03 + rand() * 0.06 : 0.35 + rand() * 0.4) * sampleRate);
    const amp = 0.25 + rand() * 0.25;
    for (let n = 0; n < burst && i < out.length; n++, i++) {
      const white = rand() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const pink = (b0 + b1 + b2 + white * 0.1848) * 0.25;
      lp += 0.35 * (pink - lp);
      const env = Math.sin((Math.PI * n) / burst);
      out[i] = Math.max(-32767, Math.min(32767, Math.round(lp * env * amp * 32767)));
    }
    for (let n = 0; n < gap && i < out.length; n++, i++) out[i] = Math.round((rand() * 2 - 1) * 60);
  }
  return out;
}
