import { describe, expect, it } from 'vitest';
import { histogramQuantiles } from '../src/metrics';

const TEXT = [
  '# HELP rg_tts_ttfb_ms Tiempo hasta el primer byte',
  '# TYPE rg_tts_ttfb_ms histogram',
  'rg_tts_ttfb_ms_bucket{le="100",lang="en",provider="soniox"} 2',
  'rg_tts_ttfb_ms_bucket{le="200",lang="en",provider="soniox"} 10',
  'rg_tts_ttfb_ms_bucket{le="300",lang="en",provider="soniox"} 19',
  'rg_tts_ttfb_ms_bucket{le="+Inf",lang="en",provider="soniox"} 20',
  'rg_tts_ttfb_ms_sum{lang="en",provider="soniox"} 4100',
  'rg_tts_ttfb_ms_count{lang="en",provider="soniox"} 20',
  'rg_tts_ttfb_ms_bucket{le="100",lang="fr",provider="soniox"} 0',
  'rg_tts_ttfb_ms_bucket{le="+Inf",lang="fr",provider="soniox"} 0',
].join('\n');

describe('histogramQuantiles', () => {
  it('cuantiles conservadores (límite superior del cubo) filtrando por etiquetas', () => {
    expect(histogramQuantiles(TEXT, 'rg_tts_ttfb_ms', { lang: 'en' })).toEqual({ count: 20, p50: 200, p95: 300 });
  });
  it('sin muestras o sin la métrica → null', () => {
    expect(histogramQuantiles(TEXT, 'rg_tts_ttfb_ms', { lang: 'fr' })).toBeNull();
    expect(histogramQuantiles(TEXT, 'rg_otra', {})).toBeNull();
  });
  it('si el cuantil cae en +Inf, devuelve el último cubo finito', () => {
    const t = 'm_bucket{le="100"} 1\nm_bucket{le="+Inf"} 10';
    expect(histogramQuantiles(t, 'm', {})).toEqual({ count: 10, p50: 100, p95: 100 });
  });
});
