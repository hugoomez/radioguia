// packages/contracts/src/constants.ts
import { z } from 'zod';

export const CONTRACTS_VERSION = 1 as const;

export const SOURCE_LANG = 'es' as const;
export const TARGET_LANGS = ['en', 'fr', 'de', 'it', 'pt'] as const;
export const LangSchema = z.enum(['es', 'en', 'fr', 'de', 'it', 'pt']);
export const TargetLangSchema = z.enum(TARGET_LANGS);
export type Lang = z.infer<typeof LangSchema>;
export type TargetLang = z.infer<typeof TargetLangSchema>;

export const LANG_META: Record<Lang, { endonym: string; bcp47: string; colorVar: string }> = {
  es: { endonym: 'Español',   bcp47: 'es-ES', colorVar: '--lang-es' },
  en: { endonym: 'English',   bcp47: 'en-GB', colorVar: '--lang-en' },
  fr: { endonym: 'Français',  bcp47: 'fr-FR', colorVar: '--lang-fr' },
  de: { endonym: 'Deutsch',   bcp47: 'de-DE', colorVar: '--lang-de' },
  it: { endonym: 'Italiano',  bcp47: 'it-IT', colorVar: '--lang-it' },
  pt: { endonym: 'Português', bcp47: 'pt-PT', colorVar: '--lang-pt' },
};

// Nombres de sala, identidades, pistas, temas y RPC
export const roomName = (sessionId: string) => `rg_${sessionId}`;
export const IDENTITY = {
  guide: (userId: string) => `guide_${userId}`,
  translator: 'translator',
  listener: (anonId: string) => `listener_${anonId}`,
  projector: (nonce: string) => `projector_${nonce}`,
} as const;
export const TRACK = {
  guideMic: 'guide-mic',
  translated: (lang: TargetLang) => `tr-${lang}` as const,
} as const;
export const TOPIC = {
  caption: 'rg.caption.v1',   // translator → todos
  status:  'rg.status.v1',    // translator → todos, 1 Hz
  control: 'rg.control.v1',   // guide → translator
  flag:    'rg.flag.v1',      // listener → translator
} as const;
export const RPC = {
  backfill: 'rg.captions.backfill', // listener → translator
  ping:     'rg.ping',              // cualquiera → translator (sincronía de reloj)
} as const;
export const PARTICIPANT_ATTR = { lang: 'lang', role: 'role' } as const; // role: guide|listener|projector|translator

// Códigos de acceso: 6 caracteres. Los GENERADOS usan un alfabeto sin ambigüedades (sin 0, O, 1, I, L).
// El esquema acepta cualquier mayúscula para permitir códigos elegidos en el plan demo (p. ej. "OVIEDO").
// La entrada del usuario se normaliza con toUpperCase() y trim() antes de validar.
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JoinCodeSchema = z.string().regex(/^[A-Z2-9]{6}$/);
export const SessionIdSchema = z.string().regex(/^[a-z0-9]{12}$/); // nanoid(12) minúsculas+dígitos

// Límites
export const LIMITS = {
  maxGlossaryTerms: 200,
  maxTargetLangsPerSession: 6,
  maxSessionMinutes: 240,         // por debajo del límite de 300 min por flujo de Soniox
  maxParticipantsPerRoom: 150,
  captionMaxChars: 600,
  backfillMaxSegments: 50,
  guideAbsenceTimeoutMin: 10,
} as const;

// Precios usados para el contador de coste (USD). Revisar si cambian.
export const PRICING = {
  updatedAt: '2026-11-28',
  sonioxSttUsdPerStreamHour: 0.12,   // incluye traducción
  sonioxTtsUsdPerAudioHour: 0.70,
  cartesiaUsdPerMillionChars: 50,
} as const;

// Umbrales del control de retraso (ms). §8.5
export const LAG = {
  greenMaxMs: 2500,
  amberMaxMs: 4500,
  dropAboveMs: 7000,
  guideAlertAfterMs: 3000,
} as const;
