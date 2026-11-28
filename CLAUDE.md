# Radioguía — instrucciones para agentes

1. Lee docs/BRIEFING.md y tu plan en docs/plans/ (00-COMMON si eres el agente común; A/B/C si no).
2. Solo editas las rutas de tu letra en docs/plans/ownership.json (y las "shared" con cuidado).
3. Contratos (packages/contracts y packages/realtime-client/src/api.ts): solo en ramas contract/*, PR dedicado.
4. Nunca crees cuentas, ni aceptes términos, ni introduzcas pagos, ni escribas secretos en ficheros versionados.
   Si falta una clave: entrada en docs/plans/BLOCKERS.md y sigue con el mock.
5. Un PR por tarea: rebase sobre origin/main, pnpm typecheck && pnpm lint && pnpm test, gh pr create, gh pr merge --auto --squash.
6. Si main está en rojo por tu PR: lo arreglas o lo reviertes antes de seguir.
7. Consulta la documentación oficial actual antes de usar una API externa.
8. Si te atascas (ver tu plan §7): para, apunta en BLOCKERS.md, pasa a la siguiente tarea independiente.

## Datos prácticos

- Letras: A = tiempo real/backend/infra, B = pipeline de IA, C = producto/UI (docs/plans/README.md §1).
- Ramas: `feat/A-NN-nombre`, `feat/B-…`, `feat/C-…`; contratos `contract/NN-…`. La CI (`scripts/ci/ownership-guard.mjs`) rechaza ficheros fuera de tu letra.
- Señales de sincronización: tu `docs/plans/status/X.json` (clave `ready`), en el mismo PR que termina la capacidad. Catálogo en docs/plans/README.md §4.2.
- Mocks: `NEXT_PUBLIC_MOCK_API=1`, `NEXT_PUBLIC_MOCK_REALTIME=1`, `?mock=<escenario>` en las páginas, `STT_ENGINE=mock`, `TTS_PROVIDER=mock`, `tools/mock-translator`.
- Servicios locales: `pnpm infra:up` (LiveKit `--dev` con `devkey`/`secret` en :7880, Postgres en :5432).
- Biome formatea: `pnpm format` antes de commitear. Ficheros con LF (`.gitattributes`).
- Decisiones no previstas: la opción más simple que funcione el viernes, apuntada al final de docs/DECISIONS.md.
