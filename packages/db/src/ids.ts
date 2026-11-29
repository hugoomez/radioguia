import { customAlphabet } from 'nanoid';

/** Identificadores de aplicación: nanoid(12) con minúsculas y dígitos (BRIEFING §7, `SessionIdSchema`). */
export const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);
