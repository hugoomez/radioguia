# Respuestas de Soniox para las pruebas del parser

- `*.synthetic.jsonl`: escritas a mano el 29/11/2026 con el formato de docs.soniox.com (WebSocket API, Real-time translation, Endpoint detection, Manual finalization). **No** son respuestas reales: no había `SONIOX_API_KEY` (ver docs/plans/BLOCKERS.md, B04).
- `recorded/*.jsonl`: respuestas reales grabadas con `SONIOX_RECORD=1` (una línea por mensaje del servidor; nunca audio). Cuando existan, sustituyen a las sintéticas en `test/soniox-stt.test.ts`.

Cada línea es un mensaje del servidor tal cual.
