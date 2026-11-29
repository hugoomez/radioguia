// Copias de LANG_META y LAG de @radioguia/contracts SIN zod: importar el paquete de contratos mete zod (~35 KB) en
// el JS inicial de /l/[code] (C15). Un test (brand.test.tsx) comprueba que coinciden con los contratos.
import type { Lang } from '@radioguia/contracts';

export const LANG_META: Record<Lang, { endonym: string; bcp47: string; colorVar: string }> = {
  es: { endonym: 'Español', bcp47: 'es-ES', colorVar: '--lang-es' },
  en: { endonym: 'English', bcp47: 'en-GB', colorVar: '--lang-en' },
  fr: { endonym: 'Français', bcp47: 'fr-FR', colorVar: '--lang-fr' },
  de: { endonym: 'Deutsch', bcp47: 'de-DE', colorVar: '--lang-de' },
  it: { endonym: 'Italiano', bcp47: 'it-IT', colorVar: '--lang-it' },
  pt: { endonym: 'Português', bcp47: 'pt-PT', colorVar: '--lang-pt' },
};

export const LAG = { greenMaxMs: 2500, amberMaxMs: 4500, dropAboveMs: 7000, guideAlertAfterMs: 3000 } as const;

/** Mismo patrón que JoinCodeSchema (6 caracteres en mayúscula o 2–9). */
export const JOIN_CODE_RE = /^[A-Z2-9]{6}$/;
