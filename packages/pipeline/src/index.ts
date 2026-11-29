/** Lógica pura del pipeline de IA. Dueño: B (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/pipeline' as const;

export { type CondenseResult, condense } from './condense';
export {
  type CostBreakdown,
  CostMeter,
  type CostMeterOptions,
  type CostPhase,
  type CostSnapshot,
  costPerSpokenHourPerLang,
  estimateTour,
  monthlyPlanCostUsd,
  sttCostUsd,
  type TtsBilling,
  ttsCostUsd,
} from './cost';
export {
  ALERT_AFTER_MS,
  HYSTERESIS_MS,
  HYSTERESIS_SEGMENTS,
  LagController,
  type LagControllerOptions,
  type LagDecision,
  type LagLevel,
  LEVEL_FLOOR_MS,
  LEVEL_SPEED,
  levelFor,
  type SilenceTrim,
  TRIM_KEEP_MS,
} from './lag-controller';
export { SeqRing } from './ring-buffer';
export {
  alnumCount,
  createSegmenter,
  type FlushReason,
  type PartialCaption,
  SEGMENTER,
  type Segment,
  type Segmenter,
  type SegmenterOptions,
  type SegmenterTokens,
} from './segmenter';
export { SilenceTrimmer, type SilenceTrimmerOptions } from './silence';
export { percentile, RollingWindow } from './stats';
