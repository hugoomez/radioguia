import type { TargetLang } from './constants';

// packages/pipeline/src/types.ts — contrato interno de C, documentado aquí para tests
export interface SourceToken { text: string; startMs: number; endMs: number; isFinal: boolean; } // ms relativos al inicio del flujo
export interface TranslationToken { text: string; isFinal: boolean; }
export interface SpeakableSegment {
  lang: TargetLang; seq: number; text: string;
  srcStartWallMs: number; srcEndWallMs: number;   // pasados a reloj de pared
  createdAtMs: number; flushReason: 'sentence' | 'clause' | 'length' | 'silence' | 'endpoint' | 'flush';
}
export interface PlannedSegment extends SpeakableSegment {
  speed: number; condensed: boolean; skipped: boolean;
  enqueuedAtMs: number; plannedStartMs: number; durationMs?: number;
}
