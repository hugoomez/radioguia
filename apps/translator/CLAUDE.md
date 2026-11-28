# apps/translator — instrucciones para agentes

Worker traductor (Agente B). Node 24, TypeScript, Fastify, `@livekit/rtc-node`, `@soniox/node`. Diseño en docs/BRIEFING.md §3, §6.3–§6.7 y §8; plan en docs/plans/B-AI-PIPELINE.md.

- Sin base de datos y sin estado persistente: todo llega en `POST /v1/sessions/:id/start` (`StartSessionRequestSchema`) y las métricas vuelven por HTTP al `callback`.
- La lógica de decisión (segmentar, velocidad, descartes, coste) va en `packages/pipeline` como funciones puras con reloj inyectable; aquí solo E/S.
- Todo mensaje publicado se valida con `RealtimeMessageSchema` (y se codifica con `encodeMessage` de `@radioguia/contracts`).
- Sin clave de Soniox: `STT_ENGINE=mock`, `TTS_PROVIDER=mock`. Los tests con Soniox real solo a mano (`SONIOX_LIVE_TEST=1`).
- Nunca escribas audio en disco ni registres el texto completo de los subtítulos en los logs de producción.
- `tools/mock-translator` imita la API de este worker: si cambias el comportamiento observable, mantenlo alineado.
