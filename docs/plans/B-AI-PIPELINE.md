# Plan B · AI-PIPELINE — transcripción, traducción, voz, control del retraso y costes

> **Agente:** B. **Rama:** `feat/B-NN-nombre`. **Worktree:** `../radioguia-B`.
> **Arranca:** con la etiqueta `common-done`. **Termina su trabajo en paralelo:** martes 1/12, 23:59; después apoya `INTEGRATION.md`.
> **Lee antes:** `CLAUDE.md`, `docs/BRIEFING.md` (sobre todo §3, §6.3–§6.7, **§8 entero**, §10, §12.6) y `docs/plans/00-COMMON.md` §0, K03 y K08.

---

## 1. Objetivo y propiedad

**Objetivo:** el worker `apps/translator` que convierte la voz del guía en subtítulos y voz traducida en 3+ idiomas, con el retraso bajo control (p95 < 3 s en 3 minutos de habla continua) y midiendo su coste; más el banco de pruebas de retraso con informe automático de coste por tour, y los recursos grabados para la demo y su plan B.

**Carpetas de las que B es dueño:**

- `apps/translator/` (todo: código, `Dockerfile`, tests, `CLAUDE.md`)
- `packages/pipeline/` (lógica pura: segmentador, controlador de retraso, condensación, coste, *ring buffer*)
- `tools/latency/`, `tools/mock-translator/`, `tools/demo-replay/`
- `fixtures/audio/`, `fixtures/captions/`, `fixtures/glossary/`, `fixtures/demo-replay/`
- `docs/reports/latency/`, `docs/RUNBOOK-DEMO.md`, `docs/plans/status/B.json`

**Compartidas (con cuidado):** `pnpm-lock.yaml`, `docs/plans/BLOCKERS.md` (sección B), `docs/DECISIONS.md` (solo añadir).

**NO puede tocar:** `apps/web/**`, `packages/db|realtime-client|config|i18n/`, `infra/` (el `fly.toml` es de A: si necesitas cambiar memoria, puertos o *health checks*, issue `needs-A`), `tools/loadtest|fake-guide/` (de A; **sí puedes ejecutarlos**), `.github/`, contratos (solo con PR `contract/*`).

---

## 2. Dependencias y mocks

| Necesita | De | Mientras no esté, usa |
| --- | --- | --- |
| Contratos, LiveKit local, `fake-guide`, `mock-translator` | Fase común | — |
| `SONIOX_API_KEY` | Humanos | Motores `mock` (§B02) y respuestas de Soniox grabadas/sintéticas en `apps/translator/test/fixtures/soniox/`; apuntar en BLOCKERS |
| Una web que llame a `start` | A (`api.sessions`) | `apps/translator/scripts/dev-start.ts`: crea sala con `RoomServiceClient`, acuña token de traductor y llama a tu propio `/v1/sessions/:id/start` |
| Oyentes | A (`loadtest`) / C | *Bots* de `tools/loadtest` (ejecutarlos, no editarlos) o el *bot* mínimo de `tools/latency` |
| Grabaciones reales en español | Humanos (dom 29, 12:00) | Monólogo sintético generado con Soniox TTS en español (B08 paso 1) marcado como "sintético" en los informes |
| Despliegue en Fly.io | A (A16) | Ejecutar en local |

El worker **no accede a la base de datos**: todo llega en `StartSessionRequest` y vuelve por los *callbacks* (§6.3 del briefing).

---

## 3. Tareas

Leyenda: **[DEMO]** imprescindible · **[EXTRA]** si sobra tiempo. Hora objetivo.

### B01 · Worker base: API interna, gestor de sesiones, configuración [DEMO] · dom 29, 01:30

- **Archivos:** `apps/translator/src/index.ts`, `src/config.ts` (variables validadas con Zod al arrancar; mensaje claro si falta algo; `STT_ENGINE`/`TTS_PROVIDER` por defecto `mock` si no hay clave de Soniox), `src/auth.ts`, `src/http/routes.ts`, `src/session/SessionManager.ts`, `src/session/TourSession.ts` (esqueleto con la máquina de estados `starting → live ⇄ paused → ending → ended | error`), `src/metrics/registry.ts` (prom-client con las métricas de §8.8 del briefing), `src/log.ts` (pino).
- **Pasos:** tomar como referencia la superficie de `tools/mock-translator` (misma API, mismas validaciones) y reimplementarla aquí con `fastify-type-provider-zod`; `start` idempotente por `sessionId`; `stop` con vaciado de colas ≤ 4 s; apagado ordenado con `SIGTERM` (termina sesiones, envía resúmenes, `dispose()` de rtc-node).
- **Pruebas:** `test/api.test.ts`: 401 sin Bearer; 400 con cuerpo inválido; `start` ×2 → una sesión; `stop` de sesión inexistente → 404; `/metrics` expone `rg_lag_ms`.
- **Aceptación:** **sync** `worker.api`.

### B02 · Entrada/salida LiveKit y motores *mock* [DEMO] · dom 29, 04:00

- **Archivos:** `src/livekit/room.ts`, `src/livekit/audio-in.ts`, `src/livekit/publishers.ts`, `src/livekit/data.ts`, `src/livekit/listeners.ts`, `src/engines/types.ts`, `src/engines/mock/stt.ts`, `src/engines/mock/tts.ts`, `test/integration/room.test.ts`.
- **Pasos:**
  1. Unirse con el token recibido; suscribirse **solo** a `guide-mic`; `AudioStream` a 16 kHz mono (o 48 kHz + `AudioResampler`), trozos de 40 ms; `streamStartWallMs`.
  2. `publishers.ts`: una `AudioSource(48000, 1)` + `LocalAudioTrack` llamada `tr-{lang}` por idioma destino, publicadas al arrancar; cola de tramas de 10 ms; `queuedMs()` y `clear()`.
  3. `data.ts`: `publishCaption`, `publishStatus` (con `encodeMessage`, `reliable`, `topic`), recepción de `control` y `flag` filtrando por `topic` y validando.
  4. `listeners.ts`: cuenta participantes con atributo `role=listener` por `lang` (eventos `ParticipantConnected`, `ParticipantDisconnected`, `ParticipantAttributesChanged`).
  5. Interfaces (`types.ts`):
     ```ts
     interface SttTranslateStream { // un flujo de Soniox (es o un destino)
       write(pcm16k: Int16Array): void; pause(): void; resume(): void; close(): Promise<void>;
       on(ev: 'tokens', cb: (t: { original: SourceToken[]; translation: TranslationToken[]; endpoint: boolean }) => void): void;
       on(ev: 'error', cb: (e: EngineError) => void): void;
     }
     interface SttTranslateEngine { open(cfg: SttStreamConfig): Promise<SttTranslateStream> }
     interface TtsEngine { synthesize(text: string, opts: { lang: TargetLang; voice: string; speed: number }): AsyncIterable<Int16Array>; warm(lang: TargetLang): Promise<void> }
     ```
  6. Motores *mock* deterministas: `MockStt` lee un guion (`test/fixtures/catedral-script.json`: texto en español con tiempos y traducciones por idioma) y emite tokens al ritmo del audio recibido; `MockTts` produce un tono de duración `chars / 15 s / speed` con TTFB configurable.
- **Pruebas:** integración con LiveKit de Docker: `fake-guide` publica `synthetic-voice-60s.wav`, el worker (motores *mock*) publica `tr-en` con audio y `caption` válidos; un *bot* oyente con `lang=fr` hace subir `listeners.fr` a 1 en `status`.
- **Aceptación:** **sync** `worker.livekit`.

### B03 · Segmentador [DEMO] · dom 29, 06:00

- **Archivos:** `packages/pipeline/src/segmenter.ts`, `test/segmenter.test.ts`.
- **Qué:** las 6 reglas de §8.4 del briefing con los umbrales exactos (40 caracteres, 120, 700 ms), reloj inyectable, conversión de `start_ms/end_ms` a reloj de pared con `UPLINK_MS`, descarte de ruido (< 2 alfanuméricos), parciales con *throttle* de 120 ms.
- **API:** `createSegmenter({ lang, now, uplinkMs, streamStartWallMs, onPartial, onSegment })` → `{ push(tokens), tick(), flush(reason) }`.
- **Pruebas:** tabla de casos de §12.2 del briefing (puntuación, `<end>`, coma con 39/40, 120, silencio 699/700 ms, `flush`), parciales que no generan segmentos, texto con "¿…?" y "¡…!", tokens de traducción sin tiempos (el `srcSpan` sale de los originales finales).
- **Aceptación:** cobertura de líneas ≥ 95 % del fichero; **sync** `pipeline.segmenter`.

### B04 · Motor Soniox STT + traducción [DEMO] · dom 29, 09:00

- **Archivos:** `src/engines/soniox/stt.ts`, `src/engines/soniox/context.ts`, `test/soniox-stt.test.ts`, `test/fixtures/soniox/*.jsonl`.
- **Pasos:**
  1. Abrir con `@soniox/node` (`client.realtime.stt(...)`) o WebSocket propio si el SDK no expone algo necesario; clave en la cabecera, nunca en el mensaje de inicio; `SONIOX_WS_URL` configurable (endpoint UE).
  2. Configuración exacta de §8.3 del briefing (`stt-rt-v6`, `pcm_s16le` 16 kHz, `language_hints: ['es']`, `enable_endpoint_detection`, `max_endpoint_delay_ms: 1000`, `client_reference_id`, `translation.one_way` en los destinos, ninguno en el flujo `es`).
  3. `context.ts`: `buildContext(tourContext, glossary, lang)` → `{ general, text, terms, translation_terms }` (términos vacíos para un idioma ⇒ `source = target`).
  4. Separar tokens por `translation_status` (`original` vs `translation`), `is_final`, `<end>` de *endpoint*; tolerar tokens `none`.
  5. `pause()`/`resume()` cuando el guía silencia o pierde la pista (el SDK manda *keepalive*).
- **Si no hay clave:** escribir `test/fixtures/soniox/*.jsonl` a partir del formato documentado (ejemplos de la documentación) y probar el *parser* con ellos; apuntar en BLOCKERS; con la clave, grabar respuestas reales (`SONIOX_RECORD=1`) y sustituir.
- **Pruebas:** *parser* con respuestas reales/sintéticas; `buildContext` con el glosario de Oviedo; prueba real opcional (`SONIOX_LIVE_TEST=1`) con `catedral-es-60s.wav` → aparece "Cámara Santa" en la transcripción y "Holy Chamber" en la traducción inglesa.
- **Aceptación:** **sync** `engine.soniox.stt` (solo si se ha probado con la clave real; si no, `engine.soniox.stt.parser`).

### B05 · Motor Soniox TTS y salida de audio [DEMO] · dom 29, 11:30

- **Archivos:** `src/engines/soniox/tts.ts`, `src/audio/resample.ts`, `src/audio/tts-lane.ts`, `test/tts-lane.test.ts`.
- **Pasos:**
  1. Una conexión WebSocket por idioma con TTS activo (`SONIOX_TTS_WS_URL`, `tts-rt-v2`), un *stream* por segmento con su `speed` (0,7–1,3) y voz (`tour.voices[lang] ?? DEFAULT_TTS_VOICE`). Formato de salida: comprobar en la referencia de la API de TTS; pedir PCM `s16le` mono 24 kHz o el más cercano; re-muestrear a 48 kHz.
  2. `TtsLane` por idioma: cola ordenada por `seq`, **máximo 2 síntesis en vuelo**, empuja tramas de 10 ms a la `AudioSource` en orden, mide TTFB (`rg_tts_ttfb_ms`) y duración real de cada segmento, calcula `plannedStartMs`.
  3. Reintento inmediato una vez por segmento; si vuelve a fallar → modo `degraded` (§8.6 del briefing).
- **Primer sonido (S1):** con B03–B05 y **un solo idioma** (`en`) cableados en `TourSession`, publicar `tr-en` y subtítulos en `es` y `en`.
- **Pruebas:** `TtsLane` con `MockTts`: orden garantizado aunque el segmento 2 termine antes que el 1; nunca más de 2 en vuelo; `queuedMs` coherente.
- **Aceptación:** prueba manual en local: `fake-guide` con `catedral-es-60s.wav` (o el sintético de B08 si no hay grabación) → se oye inglés en un navegador conectado a la sala (usar la página `/l/<code>` con `NEXT_PUBLIC_MOCK_REALTIME=0` cuando A tenga `realtime.listener`; antes, `tools/latency --listen en` vuelca el audio recibido a `tmp/received-en.wav`). **Sync** `worker.firstsound` y `engine.soniox.tts`.

### B06 · Varios idiomas, glosario, TTS perezoso y precalentado [DEMO] · dom 29, 15:00

- **Archivos:** `src/session/TourSession.ts`, `src/session/lazy-tts.ts`, `src/session/prewarm.ts`.
- **Pasos:** crear `fixtures/glossary/oviedo.json` con los 23 términos de §8.3 del briefing (formato `GlossaryTermInput[]`, valida con el esquema; el *seed* de A lo lee); 1 + N flujos STT con el mismo audio; segmentador y `TtsLane` por idioma; subtítulos de `es` desde su flujo; TTS perezoso según `limits.lazyTts` y `listeners[lang] ≥ 1` (al llegar el primer oyente de un idioma se abre su `TtsLane`; al quedarse 2 min sin oyentes, se cierra); `captionsOnly` desactiva TTS; `prewarm` abre todos los flujos y conexiones TTS y sintetiza una frase silenciosa por idioma.
- **Pruebas:** integración con motores *mock*: 3 idiomas, solo `fr` con oyente → solo `tr-fr` tiene audio; demo (`lazyTts=false`) → los 3.
- **Aceptación:** **sync** `worker.multilang`.

### B07 · Controlador de retraso, condensación y `status` [DEMO] · dom 29, 19:00

- **Archivos:** `packages/pipeline/src/lag-controller.ts`, `src/condense.ts`, `src/stats.ts` (ventanas móviles p50/p95 de 60 s), `test/lag-controller.test.ts`, `test/condense.test.ts`; en el worker `src/session/status-publisher.ts`.
- **Qué:** exactamente §8.5 del briefing: retraso previsto, niveles N0–N4 con sus umbrales, velocidades 1,00/1,10/1,20/1,30, recorte de silencios, condensación ligera por reglas (muletillas por idioma, repeticiones; nunca cifras, fechas ni términos del glosario), histéresis (500 ms y 2 segmentos), resincronización en N4 (`clear()` + `skipped`), alerta `lag_high` tras 3 s en N3, `speaking = queueMs > 0`. `status` a 1 Hz y al cambiar `state`/`alert`.
- **Pruebas con reloj simulado** (los 5 escenarios de §12.2 del briefing): (a) estable → N0; (b) ráfaga 30 s → N2 y vuelta a N0; (c) alemán 25 % más largo → nunca N4; (d) TTFB 1,5 s → N3 + alerta; (e) extremo → N4 con `skipped`. Además, un escenario de **3 minutos simulados** de habla continua con la distribución de longitudes del monólogo que debe dar p95 < 3 000 ms con TTFB 250 ms (regresión de la lógica, corre en cada PR en < 2 s).
- **Aceptación:** **sync** `pipeline.lag`.

### B08 · Banco de pruebas de retraso (3 minutos continuos) [DEMO] · lun 30, 00:00

**Objetivo:** reproducir la grabación de un guía hablando 3 minutos seguidos, medir el retraso de la traducción por idioma contra el objetivo del briefing (**p95 < 3 000 ms**, p50 < 2 000, máx. < 6 000, < 3 % descartados, velocidad media ≤ 1,15, voz original < 500 ms) y generar el informe, incluido el coste.

- **Archivos:** `tools/latency/src/index.ts`, `src/run.ts`, `src/collector.ts`, `src/audio-onset.ts`, `src/report.ts`, `src/thresholds.ts`, `scripts/make-synthetic-monologue.ts`, `docs/reports/latency/README.md`.
- **Pasos:**
  1. **Audio de entrada:** `fixtures/audio/monologo-es-3min.wav` (grabación humana, 16 kHz mono). Si no existe el domingo a las 18:00, `make-synthetic-monologue.ts` genera uno con Soniox TTS en español a partir de un texto de 3 minutos sobre Oviedo incluido en el script (denso, sin pausas > 1 s), y el informe lo marca como **sintético** (es más limpio que la voz real: el resultado es optimista).
  2. **Ejecución:** `pnpm latency -- --api <url> | --local --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30 [--engine real|mock] [--runs 1] [--label <texto>]`:
     - Crea la sesión (por la API pública de A con el usuario demo si `--api`; o directamente en local con `RoomServiceClient` + `/v1/sessions/:id/start`), con `lazyTts=false`.
     - Lanza `tools/fake-guide` con el WAV en tiempo real.
     - Lanza 30 oyentes ejecutando `pnpm loadtest` de A (si `--listeners > 0` y está disponible) para medir con carga; si no, sigue sin carga y lo indica.
     - Un *bot* colector por idioma (`rtc-node`): sincroniza reloj con `rg.ping`, recibe `caption`/`status`, y graba la pista `tr-{lang}` para detectar el **inicio real de audio** de cada segmento (umbral de energía) y compararlo con `audio.plannedStartMs`.
  3. **Métricas por idioma:** retraso por segmento `lag = inicioAudioRecibido − srcEndMs` (con el offset de reloj), p50/p95/máx, % `skipped`, velocidad media, retraso de parciales (`emittedAtMs − srcEndMs` del primer parcial), duración traducida / duración original, TTFB p50/p95, número de alertas `lag_high`. Voz original: retraso de `guide-mic` medido por correlación de energía entre el WAV enviado y lo recibido por un *bot* `es`.
  4. **Informe automático** en `docs/reports/latency/<AAAAMMDD-HHMM>-<sha7>-<label>.md` + `.json`:
     ```
     # Retraso — <fecha> — <sha> — <entorno> — audio: real|sintético — oyentes: 30
     | lang | segments | p50 ms | p95 ms | max ms | skipped % | speed avg | partial p50 ms | ttfb p95 ms | ✅/❌ |
     | es (voz original) | — | … | … | … | — | — | … | — | |
     ## Coste
     (ver B09)
     ## Veredicto: ✅ cumple §8.5 | ❌ no cumple (qué métrica)
     ## Configuración: max_endpoint_delay_ms, umbrales del segmentador, voz, proveedor TTS
     ```
     Termina con código 1 si algún objetivo no se cumple (para usarlo en CI manual).
  5. **Modo CI:** `pnpm latency:mock` (motores *mock*, LiveKit de Docker, 45 s de audio, 5 oyentes) en el job nocturno o manual; comprueba la tubería del banco, no la calidad.
- **Plan de ajuste si no se cumple** (registrar cada intento con su informe): los 5 pasos de §8.5 del briefing en orden.
- **Pruebas:** `report.ts` con datos sintéticos (percentiles bien calculados, veredicto correcto); `audio-onset.ts` con un WAV de tonos conocidos.
- **Aceptación:** primer informe real con 3 idiomas y 30 oyentes; **sync** `bench.latency`. Cuando cumpla: **sync** `bench.p95ok` (B15).

### B09 · Medidor de coste e informe automático de coste por tour [DEMO] · lun 30, 02:00

- **Archivos:** `packages/pipeline/src/cost.ts`, `test/cost.test.ts`, en el worker `src/session/cost-meter.ts`, `tools/latency/src/cost-report.ts`, `tools/latency/src/cost-cli.ts`.
- **Qué:**
  1. `cost.ts`: fórmula de §8.9 del briefing con `PRICING` de los contratos: horas de flujo STT abiertas × 0,12 + horas de audio TTS generado × 0,70 (o caracteres × tarifa de Cartesia si `TTS_PROVIDER=cartesia`); separar coste de precalentado y de directo.
  2. El worker lo acumula por componente (`rg_cost_usd_total{component}`), lo publica en `status.costUsd` (solo directo) y en `WorkerSummary.costUsd`.
  3. **Informe de coste por tour**, generado automáticamente al final de cada ejecución del banco y con `pnpm cost:report -- --session <id> | --from-report <json>`:
     ```
     ## Coste medido en esta ejecución (3 min, 3 idiomas, 30 oyentes)
     | componente | unidades | coste |
     | STT+traducción | 4 flujos × 0,05 h | 0,024 $ |
     | TTS | en 0,048 h, fr 0,051 h, de 0,056 h | 0,109 $ |
     | total | | 0,133 $ |
     ## Extrapolación a un tour tipo (§8.9: 90 min de sesión, 60 min hablados, 3 idiomas)
     | escenario | coste |
     | medido (ratio TTS/hablado de esta ejecución) | … $ |
     | estimación del briefing | 2,8 $ |
     | por oyente con 10 / 30 / 60 oyentes | … / … / … $ |
     ## Coste por hora hablada e idioma: … $ (briefing: 0,82 $)
     ## Margen del plan Guía (39 €/mes, 5 h × 2 idiomas): coste IA … $
     ```
     (El informe no convierte divisas: deja euros y dólares separados y lo dice.)
- **Pruebas:** valores de §8.9 (90 min, 3 idiomas → 2,82 $); separación precalentado/directo; Cartesia.
- **Aceptación:** el informe aparece al final de `pnpm latency`; **sync** `report.cost`.

### B10 · Control, *flags*, RPC y *ring buffers* [DEMO] · lun 30, 04:00

- **Archivos:** `src/session/control.ts`, `src/livekit/rpc.ts`, `packages/pipeline/src/ring-buffer.ts`.
- **Qué:** `pause` (deja de enviar audio a Soniox con `pause()`, vacía TTS, estado `paused`), `resume`, `flush` (regla 6); `flag` → contadores por idioma y `status.flagsTotal`; RPC `rg.captions.backfill` (últimos 50 finales por idioma, desde `sinceSeq`, validado con `BackfillResponseSchema`) y `rg.ping` (`workerNowMs`).
- **Pruebas:** integración: un oyente pide *backfill* tras perder 5 segmentos y los recibe en orden; `pause` detiene `tr-*` en < 500 ms.
- **Aceptación:** **sync** `worker.rpc` (A lo necesita para A12).

### B11 · Errores, resiliencia y límites [DEMO] · lun 30, 07:00

- **Archivos:** `src/engines/soniox/errors.ts`, `src/session/rotation.ts`, `src/session/budget.ts`, `src/session/timeouts.ts`.
- **Qué:** tabla de §8.7 del briefing (408, 413 con **rotación preventiva a los 235 min**, 429, 402, 5xx con esperas); TTS caído → `degraded` y reconexión con espera hasta 60 s; flujo `es` caído → sin subtítulos en español pero el resto sigue; guía ausente 10 min y sin oyentes → `ended` (`guide_timeout`); 240 min → fin con aviso a los 230; `AI_DAILY_BUDGET_USD` → sesiones nuevas en `captionsOnly`.
- **Pruebas:** motores *mock* que inyectan cada error; rotación simulada con reloj falso (sin huecos de subtítulos); reinicio del proceso → `start` de nuevo recupera la sesión (lo usa A12).
- **Aceptación:** **sync** `worker.resilience`.

### B12 · Imagen Docker y preparación para Fly.io [DEMO] · lun 30, 09:00

- **Archivos:** `apps/translator/Dockerfile` (multi-etapa, `node:24-bookworm-slim`, `pnpm deploy --filter @radioguia/translator --prod`, binarios nativos de rtc-node para `linux-x64-gnu`, usuario no root, `HEALTHCHECK` a `/healthz`), `apps/translator/.dockerignore`, `apps/translator/README.md` (variables y cómo desplegar con el `fly.toml` de A).
- **Pruebas:** `docker build` en CI (job propio del paquete vía `pnpm --filter @radioguia/translator docker:build` si A lo añade al workflow; si no, issue `needs-A` y probar en local); el contenedor arranca y responde `/healthz`; `SIGTERM` termina en < 10 s.
- **Aceptación:** **sync** `worker.docker` → A despliega (A16).

### B13 · Grabación real de la demo y recursos del plan B [DEMO] · lun 30, 08:00 (necesario para C antes del pulido)

- **Archivos:** `tools/demo-replay/src/record.ts`, `src/export.ts`, `fixtures/captions/demo-catedral.json` (sustituye a la versión manual, `source: "recorded"`), `fixtures/demo-replay/timeline.json`, `fixtures/demo-replay/{es,en,fr,de}.wav`.
- **Pasos:** `pnpm demo-replay record -- --session <id> --out fixtures/demo-replay/` se une como oyente oculto, guarda todos los mensajes con su `atMs` relativo y graba las cuatro pistas (es = `guide-mic`); ejecutar con `catedral-es-60s.wav` real y el worker real; `export` valida con `TimelineSchema` y escribe ambos ficheros. Revisión humana de las traducciones en el PR (lo pide en la descripción).
- **Aceptación:** los ficheros validan; el *mock* del navegador (que lee la línea de tiempo) muestra los subtítulos reales; **sync** `fixtures.captions.real` y `replay.assets`.

### B14 · Elección de voces [DEMO] · dom 29, 14:00 (corto)

- **Pasos:** `apps/translator/scripts/voice-samples.ts` sintetiza el párrafo de §10.5 del briefing traducido en `en`, `fr`, `de` con 4–6 voces de `tts-rt-v2` → `fixtures/audio/voices/<voz>-<lang>.wav` + `index.md`; B apunta en BLOCKERS "pendiente humano: elegir voz" con el enlace; mientras, usa la primera. Cuando el humano decida, B fija `DEFAULT_TTS_VOICE` en `apps/translator/.env.example` (el valor real lo pone el humano en Fly) y en DECISIONS.
- **Aceptación:** **sync** `tts.voice`.

### B15 · Ajuste hasta cumplir el objetivo de retraso [DEMO] · lun 30 – mar 1

- Ejecutar el banco con el monólogo real y 30 oyentes; aplicar el plan de ajuste de §8.5 del briefing; cada cambio de parámetro va en su PR con el informe antes/después.
- **Aceptación:** informe con veredicto ✅ en los 3 idiomas → **sync** `bench.p95ok`. Si el martes a las 20:00 no se cumple, se fija la mejor configuración, se escribe en BLOCKERS el p95 obtenido y se propone a los humanos acortar las frases del guion de la demo.

### B16 · `RUNBOOK-DEMO.md` [DEMO] · mar 1, 18:00

- Checklist de §10.4 del briefing convertido en procedimiento con comandos (`pnpm demo:create`, `demo:health`, `check-staging.sh` de A; cómo leer la capa `D` del proyector; qué hacer en B0–B3), teléfonos de contacto en blanco para que los rellenen los humanos, y la tabla de "síntoma → acción".

### B17 · [EXTRA] TTS Cartesia de respaldo

- `src/engines/cartesia/tts.ts` (Sonic 3, WebSocket, `speed` 0,6–1,5), seleccionable con `TTS_PROVIDER=cartesia`; incluido en el informe de coste.

### B18 · [EXTRA] Motor Gemini Live Translate

- `src/engines/gemini/live.ts`: una sesión de `gemini-3.5-live-translate-preview` por idioma, audio de salida directo a `TtsLane` (sin segmentador ni TTS), subtítulos de su transcripción; sin glosario (avisarlo en `status` con `mode: 'normal'` y una nota en logs). Solo si `bench.p95ok` está y queda tiempo.

### B19 · [EXTRA] Condensación con LLM y vista previa de voces

- `CONDENSE_LLM=on` (solo en N3); `POST /v1/voices/preview` (`{lang, voice}` → MP3) para A19; **sync** `worker.voices`.

---

## 4. Flujo de git

Igual que el plan A §4, con estos nombres:

```bash
git worktree add ../radioguia-B origin/main -b feat/B-00-setup
cd ../radioguia-B && pnpm install && pnpm infra:up
# por tarea:
git fetch origin && git switch -c feat/B-03-segmentador origin/main
# … commits pequeños …
gh pr list --label contract-change --state open
git fetch origin && git rebase origin/main
pnpm install && pnpm typecheck && pnpm lint && pnpm test
# status/B.json: currentTask, done += "B03", ready["pipeline.segmenter"]
git push -u origin feat/B-03-segmentador
gh pr create --fill --label B --label demo-critical --title "B03 · Segmentador"
gh pr merge --auto --squash        # o scripts/merge-when-green.sh <n>
gh pr checks --watch
```

- Conflicto en `pnpm-lock.yaml`: el de `main` y `pnpm install` (plan A §4.2).
- Los tests que necesitan Soniox real (`SONIOX_LIVE_TEST=1`) **no** corren en CI; los informes de retraso se suben como ficheros Markdown/JSON en `docs/reports/latency/` dentro del PR de la tarea.
- Nunca *force push* a `main`, nunca saltarse la CI, nunca subir audio con voces de personas sin su permiso (las grabaciones de los humanos sí, con su consentimiento).
- Contratos: plan A §4.3 (rama `contract/*`, PR dedicado, aprobación humana). Candidatos probables: ninguno; si el formato de Soniox obliga a algo, se resuelve **dentro** del worker.

---

## 5. Puntos de sincronización

| Clave en `status/B.json` | Tarea | Qué desbloquea |
| --- | --- | --- |
| `worker.api` | B01 | A prueba `start/stop` contra el worker real en local |
| `worker.livekit` | B02 | Integración de sala con motores *mock* |
| `pipeline.segmenter`, `pipeline.lag` | B03, B07 | — (internas; informan del progreso) |
| `engine.soniox.stt`, `engine.soniox.tts`, `worker.firstsound` | B04, B05 | **S1 primer sonido**: A conecta la web; C prueba con voz real |
| `tts.voice` | B14 | Humanos eligen voz |
| `worker.multilang` | B06 | 3 idiomas en pantallas y proyector |
| `bench.latency`, `report.cost` | B08, B09 | Datos para el pitch e integración |
| `worker.rpc` | B10 | A12 (*backfill* y reloj con el worker real) |
| `worker.resilience` | B11 | Pruebas de reconexión de A con el worker real |
| `worker.docker` | B12 | A16 (desplegar el worker real) |
| `fixtures.captions.real`, `replay.assets` | B13 | C pule con subtítulos reales; A11 *replay* real; plan B2 |
| `bench.p95ok` | B15 | Criterio de la demo |

**De qué depende B:** A `api.sessions` (para probar con la web; mientras, `scripts/dev-start.ts`), A `deploy.translator` (para medir en Fly.io; mientras, local), humanos (clave de Soniox, grabaciones, voz).

---

## 6. Definición de terminado (martes 1/12, 23:59)

- [ ] B01–B16 mezcladas (B17–B19 opcionales).
- [ ] Informe de retraso con el **monólogo real de 3 minutos**, 3 idiomas, 30 oyentes, en el worker desplegado: veredicto ✅ (o, si no, el mejor resultado documentado y el plan de mitigación aceptado por los humanos en BLOCKERS).
- [ ] Informe de coste por tour generado automáticamente en la misma ejecución, con la extrapolación a 90 minutos.
- [ ] `fixtures/captions/demo-catedral.json` y `fixtures/demo-replay/*` grabados de una sesión real.
- [ ] El worker sobrevive a: caída de TTS (pasa a `degraded` y vuelve), reinicio del proceso (se recupera con `start`), 3 sesiones simultáneas.

**Demo verificable de B:** `pnpm latency -- --api https://<app> --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30` termina con el veredicto ✅ y escribe los dos informes; mientras corre, un humano escucha `tr-de` en un móvil y la voz va unos 2 segundos detrás del guía.

---

## 7. Si te atascas

Mismas reglas que el plan A §7 (45 minutos o dos enfoques; carpeta ajena; contrato; clave que falta; documentación que contradice el briefing): entrada en la sección **B** de `docs/plans/BLOCKERS.md`, `gh issue create --label blocker --label B`, y siguiente tarea independiente.

Casos típicos y qué hacer:
- **Sin clave de Soniox:** todo con motores *mock* y respuestas sintéticas; B04/B05 se completan como *parser*/cola, y se marcan `engine.soniox.*` cuando llegue la clave.
- **La API de Soniox no coincide con el briefing** (nombres de campos, formatos de audio del TTS): adapta **dentro** de `src/engines/soniox/` y documenta en DECISIONS; no cambies contratos.
- **`@livekit/rtc-node` falla con binarios nativos en Node 24:** probar Node 22 en el `Dockerfile` y en local, anotarlo; no cambiar `engines` del repo raíz (es de A: issue `needs-A`).
- **El p95 no baja de 3 s:** no "maquilles" la métrica; aplica el plan de ajuste, documenta y avisa.

**Orden de recorte si vas tarde:** B19 → B18 → B17 → condensación ligera de B07 (dejar solo velocidad y resincronización) → rotación de flujos de B11 (los tours de la demo duran minutos) → B16 lo escriben los humanos con el briefing. Nunca recortar B03–B10, B12, B13 ni el informe de B08/B09.
