# Informes de retraso

Los escribe `tools/latency` (plan B §B08) al final de cada ejecución del banco: `<AAAAMMDD-HHMM>-<sha7>-<etiqueta>.md` y su `.json` con todos los datos. Se suben en el PR de la tarea que los genera (B08, B15). Cada intento del plan de ajuste de §8.5 deja aquí su informe y su entrada en `docs/DECISIONS.md`.

## Cómo se ejecuta

```bash
pnpm infra:up                         # LiveKit --dev en Docker
# Real (necesita SONIOX_API_KEY en el entorno del worker):
pnpm latency -- --local --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30 --label real
# Tubería con motores mock (45 s, 5 oyentes; no mide calidad). Escribe en tools/latency/tmp/reports:
pnpm --filter @radioguia/latency mock
```

- Si el worker no responde en `--worker` (por defecto `http://localhost:8787`), el banco arranca uno local (con `--engine mock`, con los motores mock).
- Sin `fixtures/audio/monologo-es-3min.wav` se usa `fixtures/audio/monologo-es-3min-sintetico.wav`, si existe. Se genera con `SONIOX_API_KEY=… pnpm --filter @radioguia/latency make:monologue` y el informe lo marca como **sintético** (es más limpio que una voz real, así que el resultado es optimista).
- Sale con código 1 si no se cumple algún objetivo. Con `--engine mock`, solo si falla la tubería: un idioma sin segmentos medidos o la voz original sin medir.

## Qué se mide

| Métrica | Cómo |
| --- | --- |
| Retraso por segmento | Inicio real del audio en la pista `tr-{lang}` recibida por un oyente − `srcEndMs` del subtítulo final (el fin de lo que dijo el guía, ya corregido con `UPLINK_MS`). El inicio es el primer arranque de voz tras silencio cerca de `audio.plannedStartMs`. Si el segmento va pegado al anterior (sin silencio delante), se toma el previsto, y la tabla de detalle cuenta cuántos se midieron de cada forma. |
| p50 / p95 / máx | Percentil por rango más cercano, por idioma. |
| skipped % | Finales con `audio.skipped` (resincronización N4) ÷ finales con `audio`. |
| speed avg | Media de `audio.speed` de los segmentos que sonaron. |
| partial p50 | Primer parcial de cada segmento − su `srcEndMs`. Es negativo cuando el subtítulo provisional sale mientras el guía aún habla (lo normal). |
| ttfb | Cuantiles del histograma `rg_tts_ttfb_ms` del `/metrics` del worker (límite superior del cubo). |
| Voz original | Desfase de `guide-mic` recibido por un oyente `es` frente al WAV enviado (correlación de envolventes de energía en rejilla de 10 ms). |
| Reloj | `rg.ping` (la muestra de menor RTT de 5). Si el worker no responde (`rg.ping` llega en B10), el desfase es 0: worker y banco comparten máquina. |

Objetivos (BRIEFING §8.5): p50 < 2 000 ms · p95 < 3 000 ms · máx. < 6 000 ms · descartados < 3 % · velocidad media ≤ 1,15 · voz original < 500 ms.

## Coste (B09)

Cada informe termina con el **coste medido** de la ejecución (flujos de STT × horas, horas de voz por idioma, contrastado con `status.costUsd` del worker) y la **extrapolación a un tour tipo** de §8.9 (90 min de sesión, 60 hablados): con la proporción voz/hablado medida, la estimación del briefing (2,82 $), el coste por oyente, el coste por hora hablada e idioma y el margen del plan Guía. Se rehace desde el JSON con `pnpm --filter @radioguia/latency cost:report -- --from-report <informe>.json`. No convierte divisas.

## Ejemplo: ejecución de la tubería con motores mock (29/11, sin clave de Soniox)

No es una medida de calidad: el STT y el TTS son simulados y el audio es `synthetic-voice-60s.wav`. Sirve para ver que el banco mide de extremo a extremo.

| lang | segments | p50 ms | p95 ms | max ms | skipped % | speed avg | partial p50 ms | ttfb p95 ms | ✅/❌ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| es (voz original) | — | 90 | — | — | — | — | — | — | ✅ |
| en | 12 | 355 | 3402 | 3402 | 0 | 1.04 | -3104 | 200 | ❌ |
| fr | 13 | 355 | 2054 | 2054 | 0 | 1.02 | -2709 | 200 | ✅ |
| de | 22 | 656 | 2524 | 2755 | 0 | 1 | -1108 | 200 | ✅ |

Incluso con motores mock, el p95 del inglés pasa de 3 s por las frases largas sin comas. Es lo mismo que predijo la simulación de B07 (issue #55).

## Pendiente

- **Primer informe real** (3 idiomas, 30 oyentes, Soniox): necesita `SONIOX_API_KEY` (issues #21 y #27) y la grabación `monologo-es-3min.wav` o, en su defecto, el monólogo sintético.
- `--api <url>` (crear la sesión por la API pública con el usuario demo): todavía no. De momento, `--local`.
- Los 30 oyentes los pone el propio banco (oyentes mínimos que solo se suscriben). Cuando A tenga `pnpm loadtest` (A15), se usará ese.
- `pnpm latency:mock` en la raíz es de A (`package.json` raíz). De momento, `pnpm --filter @radioguia/latency mock`.
