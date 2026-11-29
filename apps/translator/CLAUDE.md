# apps/translator — instrucciones para agentes

Worker traductor (Agente B). Node 24, TypeScript, Fastify, `@livekit/rtc-node`, `ws` (cliente propio de Soniox; ver DECISIONS B04). Diseño en docs/BRIEFING.md §3, §6.3–§6.7 y §8; plan en docs/plans/B-AI-PIPELINE.md.

- Sin base de datos y sin estado persistente: todo llega en `POST /v1/sessions/:id/start` (`StartSessionRequestSchema`) y las métricas vuelven por HTTP al `callback`.
- La lógica de decisión (segmentar, velocidad, descartes, coste) va en `packages/pipeline` como funciones puras con reloj inyectable; aquí solo E/S.
- Todo mensaje publicado se valida con `RealtimeMessageSchema` (y se codifica con `encodeMessage` de `@radioguia/contracts`).
- Sin clave de Soniox: `STT_ENGINE=mock`, `TTS_PROVIDER=mock`. Los tests con Soniox real solo a mano (`SONIOX_LIVE_TEST=1`).
- Nunca escribas audio en disco ni registres el texto completo de los subtítulos en los logs de producción.
- `tools/mock-translator` imita la API de este worker: si cambias el comportamiento observable, mantenlo alineado.

## Cómo probar

- Imagen Docker (B12): `pnpm --filter @radioguia/translator docker:build` (contexto: la raíz). Variables y despliegue en `README.md`.

- Unitarias: `pnpm --filter @radioguia/translator test` (sin LiveKit).
- Integración con LiveKit (B02): `pnpm infra:up` y `pnpm --filter @radioguia/translator test:integration`. No corre en el job `test` de la CI (no tiene LiveKit).
- A mano: `pnpm --filter @radioguia/translator dev`, luego `pnpm --filter @radioguia/translator dev:start -- --langs en,fr,de` y `pnpm fake-guide -- --session <id>`.
- Motores mock: el guion de `MockStt` está en `test/fixtures/catedral-script.json` (derivado de `fixtures/captions/demo-catedral.json`).
- Soniox STT: unitarias con respuestas sintéticas y un servidor WebSocket falso (`test/soniox-stt.test.ts`). Prueba real (a mano, con clave y `fixtures/audio/catedral-es-60s.wav`): `SONIOX_LIVE_TEST=1 SONIOX_RECORD=1 pnpm --filter @radioguia/translator test -- soniox-stt`.
- Soniox TTS y carril de voz: `test/soniox-tts.test.ts` (servidor falso) y `test/tts-lane.test.ts` (orden, 2 en vuelo, `degraded`). Real: `SONIOX_LIVE_TEST=1 pnpm --filter @radioguia/translator test -- soniox-tts`.
- Banco de retraso (B08): `pnpm --filter @radioguia/latency mock` (tubería con motores mock, 45 s) o `pnpm latency -- --local --langs en,fr,de --listeners 30` (real, con clave). Informes en `docs/reports/latency/` (ver su README).
- Resiliencia (B11): `test/resilience.test.ts` (tabla de §8.7, supervisor con reopen/rotación sin huecos, freno diario, tiempos) y `test/integration/resilience.test.ts` (fallos inyectados con `MockSttEngine({ faults })`; reinicio del proceso). Los `seq` arrancan en `seqBase(now)`, no en 0.
- Control y RPC (B10): `test/rpc-control.test.ts` (backfill, ping, flags) y `test/integration/control.test.ts` (backfill de un oyente que llega tarde, `pause` < 500 ms, `resume`, `flagsTotal`).
- Coste (B09): la fórmula en `packages/pipeline/src/cost.ts` (`test/cost.test.ts`, valores de §8.9); aquí `test/cost-meter.test.ts`. `status.costUsd` es solo directo; el resumen suma el precalentado.
- Control de retraso: la lógica y el simulador están en `packages/pipeline` (`pnpm --filter @radioguia/pipeline test`, con cobertura). Aquí, `test/status-publisher.test.ts` (1 Hz y cambios de `alert`; recorte y `resync` del `TtsLane`).
- Varios idiomas y TTS perezoso: `test/lazy-tts.test.ts` (política y `prewarm`) y `test/integration/multilang.test.ts` (3 idiomas; solo `fr` con oyente → solo `tr-fr` con voz; demo → los 3).
- Escuchar una pista sin la web: `pnpm --filter @radioguia/latency listen -- --session <id> --listen en` → `tools/latency/tmp/received-en.wav`.
