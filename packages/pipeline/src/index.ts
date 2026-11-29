/** Lógica pura del pipeline de IA. Dueño: B (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/pipeline' as const;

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
