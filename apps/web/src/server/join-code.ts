// Códigos de acceso de 6 caracteres (plan A04, BRIEFING §6.1).
import { randomInt } from 'node:crypto';
import { JOIN_CODE_ALPHABET, JoinCodeSchema } from '@radioguia/contracts';

/** Código aleatorio sin caracteres ambiguos (sin 0, O, 1, I, L). */
export function randomJoinCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  return code;
}

/**
 * Genera un código que no use ninguna sesión activa. `isTaken` consulta la BD; el UNIQUE parcial de `join_code`
 * es la garantía final (quien inserte debe reintentar si choca).
 */
export async function generateJoinCode(isTaken: (code: string) => Promise<boolean>, maxTries = 20): Promise<string> {
  for (let i = 0; i < maxTries; i++) {
    const code = randomJoinCode();
    if (!(await isTaken(code))) return code;
  }
  throw new Error('No se encontró un código libre');
}

/** Entrada del usuario → código canónico (`trim().toUpperCase()`), o `null` si no es válido. */
export function normalizeJoinCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return JoinCodeSchema.safeParse(code).success ? code : null;
}
