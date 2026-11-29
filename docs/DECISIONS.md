# Registro de decisiones

Solo se añade al final. Formato: `### [AAAA-MM-DD] <autor> · <título>` + contexto, decisión y por qué.

---

### [2026-11-28] Común · El briefing se mueve a `docs/BRIEFING.md`
- **Contexto:** el primer commit dejó el briefing en `docs/plans/BRIEFING.md`, pero el briefing (§5), los planes y `CLAUDE.md` lo citan como `docs/BRIEFING.md`.
- **Decisión:** `git mv docs/plans/BRIEFING.md docs/BRIEFING.md` en K01, junto con el aviso del nuevo reparto (única edición del contenido).

### [2026-11-28] Común · Versiones de herramientas fijadas en K01
- **TypeScript 5.9** (`~5.9.3`): la última publicada es la 7.x (compilador nuevo); el briefing pide 5.x y no se actualiza de versión mayor durante la semana.
- **`@types/node@24`**, a juego con Node 24 LTS (la última es la 26).
- **Vitest 5**: ya no admite `vitest.workspace.ts`; en su lugar hay un `vitest.config.ts` raíz con `test.projects`. `pnpm test` sigue yendo por turbo (cada paquete ejecuta `vitest run`).
- **pnpm 11**: los *build scripts* de dependencias están bloqueados por defecto; se permiten uno a uno en `pnpm-workspace.yaml` → `allowBuilds`. `shellEmulator: true` para que `VAR=x cmd` funcione en Windows.
- **Biome 2.6**: `linter.rules.preset: "recommended"` (el campo `recommended` está obsoleto). La configuración compartida vive en `packages/config/biome.json` (`root: false`) y la raíz la extiende.
- **`pnpm lint`** llama a `biome check .` directamente desde la raíz (más rápido que pasar por turbo y cubre también los ficheros raíz). Cada paquete tiene además su script `lint` para `pnpm --filter`.

### [2026-11-28] Común · Nombres de paquete
- Todos los paquetes se llaman `@radioguia/<carpeta>`, también la web (`@radioguia/web`) y el worker (`@radioguia/translator`). `pnpm --filter web` funciona porque pnpm resuelve el nombre sin *scope* cuando no es ambiguo.

### [2026-11-28] Común · Contratos v1 (K03)
- Los ficheros `constants.ts`, `api.ts`, `worker.ts`, `realtime.ts`, `rpc.ts`, `pipeline-types.ts` (briefing §6) y `timeline.ts`, `client.ts`, `realtime-client/src/api.ts` (00-COMMON K03) se han **extraído por script** de los bloques de código de los documentos y son idénticos byte a byte. Biome no los formatea (`overrides` en `biome.json`) para que sigan siéndolo; sí los analiza.
- `pipeline-types.ts` añade solo la línea `import type { TargetLang } from './constants';`, que el bloque del briefing daba por supuesta.
- Añadidos que no cambian ningún esquema: `types.ts` y `realtime-types.ts` (alias `z.infer`/`z.input` con nombre: `Tour`, `CaptionEvent`, `StatusEvent`…), `schemas.ts` (`allSchemas()` y `toJsonSchema()`), `codec.ts` y `status.ts` (K03).
- El *snapshot* de JSON Schema vive en `packages/contracts/test/__snapshots__/schema/` (versionado). `packages/contracts/schema/` es salida de `pnpm build` y no se versiona: si el *snapshot* fuera esa misma carpeta, un `build` antes del `test` lo regeneraría y el test pasaría siempre.
- `pnpm --filter @radioguia/contracts validate:fixture <ruta> [--schema Nombre]` valida cualquier JSON (por defecto con `TimelineSchema`); la ruta se resuelve desde donde se lanzó pnpm.
- Quien consuma los contratos necesita `TextEncoder` en sus tipos: `types: ["node"]` (Node) o `lib: ["DOM"]` (navegador).

### [2026-11-28] Común · App web (K04)
- **Plantilla:** `create-next-app@16` (Next 16.4.6, React 19.3, Tailwind 4.3 con el *loader* `@tailwindcss/turbopack`, sin PostCSS). Se mantienen `cacheComponents` y `partialPrefetching` que trae la plantilla: las páginas con `params`/`searchParams` envuelven su contenido en `<Suspense>`.
- **shadcn CLI 4**, base Radix, preset `nova` (estilo `radix-nova`). La primitiva `form` ya no existe en este estilo: se instala su sustituta `field`. `cn` viene del paquete `cn` (sustituye a `clsx` + `tailwind-merge`).
- **Dónde caen los componentes generados:** Agents UI se instala en `src/components/` y `src/hooks/`; se mueven a `src/components/agents-ui/` (como dice el briefing §5) y `src/components/hooks/` (dentro de la carpeta de C). `components.json` apunta `aliases.hooks` a `@/components/hooks`. `src/lib/utils.ts` (`cn`) queda en `src/lib`, que es de A, porque todos los componentes de shadcn lo importan de ahí.
- **Biome:** el código generado (`components/ui`, `components/agents-ui`, `components/hooks`) se formatea pero no se analiza (no es nuestro); `css.parser.tailwindDirectives: true`; dominios `next` y `react` en `apps/web`.
- **Tokens:** los nombres de Tailwind son `bg-bg`, `bg-surface`, `bg-surface-2`, `border-line`, `text-text`, `text-text-muted`, `text-signal`, `bg-lang-en`… (prefijo de la utilidad + nombre del token de §9.2). Las variables de shadcn (`--background`, `--primary`, `--muted-foreground`…) se mapean a nuestros tokens, así que `text-muted-foreground` y `text-text-muted` son el mismo color. Oscuro sin atributo; claro con `data-theme="light"` (next-themes, `attribute="data-theme"`, por defecto `system`).
- **`/design` en producción** sin `?k=DESIGN_KEY` muestra la página 404 de Next, pero con estado HTTP 200 (la comprobación va dentro de `<Suspense>` por `cacheComponents` y la cabecera ya se ha enviado). Suficiente para ocultarla.
- **Fuente:** Next avisa de que no tiene métricas de *fallback* para Atkinson Hyperlegible Next; no es un error (solo afecta al CLS mientras carga).

### [2026-11-28] Común · K07 antes que K06
- El mock de tiempo real del navegador (K06) reproduce `fixtures/captions/demo-catedral.json`, que crea K07. Se mezcla K07 primero para que K06 se construya y pruebe sobre el fichero real y no sobre uno provisional.
- La línea de tiempo escrita a mano la genera `pnpm --filter @radioguia/demo-replay make:timeline` (`tools/demo-replay/scripts/handwritten-timeline.ts`, determinista). Tiempos relativos al inicio (epoch 0), `sessionId` `democatedral`: quien la reproduce suma la hora actual y reescribe el `sessionId`. 9 segmentos (§10.5), ≈ 150 palabras/min, audio encolado sin solapes por idioma, `status` a 1 Hz, oyentes 0 → 11, coste según `PRICING`.

### [2026-11-28] Común · Mock de tiempo real del navegador (K06)
- `@radioguia/realtime-client` exporta `RealtimeProvider`, `useListenerSession`, `useGuideBroadcast` y `useProjectorFeed` con los tipos exactos de `src/api.ts` (`typeof Api.useListenerSession`). Con `driver="livekit"` devuelven por ahora un estado de error `NOT_IMPLEMENTED` (lo implementa A en A09–A11); la web usa siempre `'mock'` (`apps/web/src/features/realtime/realtime-root.tsx`, constante `REALTIME_DRIVER`).
- La sesión simulada se crea en `useEffect` y el estado inicial es `loading`/`idle`/`connecting`: el primer render coincide en servidor y cliente aunque `?mock=` cambie. `?mock=`, `?speed=` y `?mute=1` se leen en el cliente.
- **`?mock=live`** no congela: reproduce la demo ya en directo (guía, oyente y proyector). El resto de estados se congelan con datos de mitad del discurso. `demo` y `live` van en bucle sin emitir `ending`/`ended`; el fin se prueba con la acción `end()` del guía o con `?mock=ended`/`?mock=summary`.
- La copia de la línea de tiempo (`src/mock/demo-timeline.ts`) se genera con `pnpm --filter @radioguia/realtime-client gen:timeline` y se versiona (el paquete no tiene paso de *build*: Next compila su código fuente). Un test falla si se desincroniza del fixture. Se carga con `import()` dinámico para no pesar en producción.
- Los `sessionId` de prueba de las URLs (`/p/x`) se sustituyen por `oviedo000001` en los mensajes simulados para que sigan cumpliendo `SessionIdSchema`.

### [2026-11-28] Común · Servicios de simulación (K08)
- `infra/docker-compose.yml`: LiveKit `--dev --node-ip 127.0.0.1` (candidatos ICE al host, también en Docker Desktop) y Postgres 17. El puerto del host de Postgres se cambia con `POSTGRES_PORT` (en la máquina del Humano 1 el 5432 lo usa otro proyecto: `POSTGRES_PORT=5433 pnpm infra:up`).
- `mock-translator` reutiliza el `TimelinePlayer` y la línea de tiempo de `@radioguia/realtime-client` mediante subrutas sin React (`/timeline-player`, `/demo-timeline`): una sola implementación de la reproducción para el navegador y para Node.
- El `status` que publica el mock-translator sustituye los oyentes de la línea de tiempo por los reales (atributo `lang` de los `listener_*`) y filtra los idiomas a `targetLangs`. El audio de cada final es un tono silábico a 48 kHz en tramas de 10 ms, o `fixtures/demo-replay/<lang>.wav` si existe.
- `fake-guide` acepta `--url/--token`, `--api/--session[/--cookie]` o solo `--session` (firma el token con las claves de LiveKit; por defecto las de `--dev`).
- `fixtures/audio/synthetic-voice-60s.wav` (1,9 MB) se versiona: es determinista y lo necesitan la CI y el proyecto `guide` de Playwright. Se regenera con `pnpm --filter @radioguia/fake-guide make:synthetic`.
- `pnpm smoke:realtime` levanta LiveKit (Docker) y el mock-translator si no responden. Plazo configurable con `SMOKE_DEADLINE_MS` (10 s por defecto; en local tarda ≈ 8 s). `pnpm typecheck` comprueba también `scripts/`.
- Biome: `noUndeclaredEnvVars` desactivada (los scripts y herramientas leen su entorno al ejecutarse; las variables que afectan a la *build* de la web ya están en `turbo.json` → `NEXT_PUBLIC_*`).

### [2026-11-28] Común · Protección de `main` (K10)
- Activada tal cual el plan: comprobaciones obligatorias `guards`, `quality`, `test`, `build`, `e2e` (`strict: false`), `enforce_admins`, 0 aprobaciones generales, historial lineal, sin *force push* ni borrado. Auto-merge, solo *squash* y borrado de ramas al mezclar.
- Como el repo es público, la protección y el auto-merge no requieren plan de pago; `scripts/merge-when-green.sh` queda como respaldo.
- Etiquetas: `contract-change`, `blocker`, `A`, `B`, `C`, `demo-critical`, `extra`, `integration`, `bug` y, además, `needs-A/B/C` (las usa el briefing §0) y `common`.
- Desde K10, también la fase común mezcla con `gh pr merge --auto --squash`.

### [2026-11-28] Común · Entorno de agentes (K11)
- `.mcp.json`: el MCP de shadcn se lanza con `npx shadcn@latest mcp --cwd apps/web` (el `components.json` está en `apps/web`; la ayuda de la CLI 4 confirma la opción `--cwd`). Comprobado con `claude mcp list`: los tres servidores conectan.
- `.claude/settings.json` añade `enabledMcpjsonServers` (aprueba los MCP del proyecto sin preguntar), `extraKnownMarketplaces` + `enabledPlugins` para `frontend-design@claude-plugins-official`, y en `deny` también `git push origin HEAD:main*` y `Read(./**/.env)`.
- `.env.example` incluye además `POSTGRES_PORT` (K08) y `NEXT_PUBLIC_MOCK_API=1` por defecto en local.

### [2026-11-29] B · Worker base (B01)
- **Arranque en `src/main.ts`**, no en `src/index.ts`: `index.ts` exporta `createWorker()` (Fastify + `SessionManager` + métricas) sin efectos al importarlo, para que los tests y `scripts/dev-start.ts` lo reutilicen. `pnpm --filter @radioguia/translator dev|start`.
- **`fastify-type-provider-zod` 7** (requiere Zod ≥ 4.2; el repo usa 4.6). Los errores de validación se devuelven con el formato `ApiErrorSchema` (`{ error: { code: 'VALIDATION', … } }`), igual que el mock-translator.
- **Bearer**: comparación en tiempo constante sobre los SHA-256 (no filtra la longitud del secreto). Sin `WORKER_SHARED_SECRET` fuera de producción se usa `dev-worker-secret-not-real`, como el mock-translator; en `NODE_ENV=production` es obligatorio y el proceso no arranca.
- **Diferencias observables con el mock-translator** (se mantienen alineadas en lo que A usa): `stats` responde siempre que la sesión exista (el mock da 404 hasta su primer `status`); `prewarm` de sesión desconocida → 404 (el mock: 202); `start` durante el apagado → 503 `WORKER_UNAVAILABLE`. Una sesión en `ended` o `error` se sustituye por otra nueva al repetir `start` (recuperación tras fallo).
- **Métricas**: un `Registry` de prom-client por instancia (no el global) con las métricas de §8.8 más `rg_sessions{state}`; las de proceso solo en `main.ts` con prefijo `rg_process_`. `/metrics` exige Bearer (§6.3: todo salvo `/healthz`).
- **`TourSession`**: la E/S entra por la interfaz `SessionIo` (`connect/prewarm/pause/resume/drain/disconnect`), que B02 implementa con LiveKit y los motores. `stop` aborta el vaciado de colas a los 4 s, desconecta y envía el `WorkerSummary` (3 intentos con espera exponencial). Se para sola con `timeout` al llegar a `limits.maxDurationMin`.

### [2026-11-29] B · Entrada/salida LiveKit y motores mock (B02)
- **Audio de entrada**: `AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 40 })` de rtc-node 1.2 ya entrega 16 kHz mono en trozos de 40 ms, así que no hace falta `AudioResampler` a la entrada. La sala se une con `autoSubscribe: false` y solo se suscribe a `guide-mic` de un participante `guide_*` / `role=guide`.
- **Reloj de pared del original**: `wall(t) = streamStartWallMs + t − UPLINK_MS`. El briefing §8.2 escribe `+ UPLINK_MS`, pero el guía dijo la frase `UPLINK_MS` *antes* de que llegara al worker. Con el signo menos el retraso medido es mayor (no se maquilla).
- **Pistas `tr-{lang}`**: cola propia de tramas de 10 ms encima de una `AudioSource(48000, 1, 100 ms)`. Con un búfer nativo pequeño, `clear()` (control `flush` y, en B07, la resincronización) corta enseguida. `queuedMs()` = cola propia + `AudioSource.queuedDuration`. Si el TTS no da 48 kHz, se re-muestrea con `AudioResampler` (calidad MEDIUM).
- **Segmentos provisionales hasta B03**: los subtítulos se cierran en el `endpoint` del motor. El final de un idioma destino se publica cuando termina la síntesis, con `audio.plannedStartMs` = hora del primer audio + cola, y el audio se encola trozo a trozo según llega (no se espera al final para que suene). `lag = plannedStartMs − srcEndWall` (§8.5) va a `rg_lag_ms` y a la ventana de 60 s de `status`.
- **Elección de motor**: si el worker está en `STT_ENGINE=mock` / `TTS_PROVIDER=mock`, manda la configuración aunque la sesión pida `soniox-cascade` (la web lo pide por defecto). Un motor no implementado lleva la sesión a `error` y no da un 500 en `start`.
- **Oyentes**: cuenta quien tenga `role=listener` o identidad `listener_*`. Sin `lang` válido cuenta como `es`.
- **`MockStt`**: el guion está en `apps/translator/test/fixtures/catedral-script.json` (derivado de `fixtures/captions/demo-catedral.json`), con reloj = audio recibido, así que es determinista. Se repite en bucle cada `durationMs`; `it`/`pt` usan el inglés con prefijo `[it]`/`[pt]`. `MockTts`: tono silábico a 48 kHz de `chars / 15 s / speed` tras un TTFB configurable (150 ms).
- **Prueba de integración** (`test/integration/room.test.ts`, `LIVEKIT_IT=1`): no corre en el job `test` de la CI (no hay LiveKit). Si A quiere que corra en CI, puede añadir `pnpm --filter @radioguia/translator test:integration` al job `e2e`, que ya levanta LiveKit.

### [2026-11-29] B · Segmentador (B03)
- `packages/pipeline/src/segmenter.ts`: `createSegmenter({ lang, now, uplinkMs, streamStartWallMs, onPartial, onSegment, textFrom? })` → `{ push, tick, flush, seq }`. `streamStartWallMs` admite una función, porque no se conoce hasta que llega la primera muestra. `textFrom: 'original'` es para el flujo `es` (mismas reglas, sin TTS).
- **Las reglas 1, 3 y 4 se evalúan token a token**, no solo al final de cada respuesta: si una respuesta trae "Welcome. We are", se corta tras "Welcome." y "We are" queda abierto. La regla 2 (`<end>` o `endpoint: true`) corta lo que quede al final de la respuesta.
- La **regla 1** acepta comillas o paréntesis de cierre tras la puntuación (`"welcome."`). Un `¿` abierto sin `?` no corta.
- La **regla 4** corta en el último espacio dentro de los 120 primeros caracteres (o a los 120 si no hay espacios) y vuelve a evaluar el resto.
- **`srcSpan`**: solo de los tokens originales finales. Si se corta un segmento que no tiene originales propios (la traducción va por detrás), se usa el último `end_ms` conocido. Si aún no se conoce `streamStartWallMs`, los tiempos del segmento son `createdAtMs`. El signo de `UPLINK_MS` es el de B02 (`− UPLINK_MS`).
- **Ruido** (< 2 caracteres alfanuméricos): se descarta sin consumir `seq`.
- **Parciales**: confirmado + provisional del segmento abierto, como máximo uno cada 120 ms y sin repetir texto. El pendiente por el *throttle* sale en el siguiente `tick()` (el worker lo llama cada 100 ms).
- **Control `flush`** del guía = regla 6 (corta lo pendiente), como dice el plan B10. En B02 vaciaba el audio de las pistas; queda corregido. La pausa y el fin de sesión también hacen `flush`.
- **Cobertura**: `packages/pipeline` ejecuta `vitest run --coverage` con umbral de líneas del 95 % sobre `segmenter.ts` (`@vitest/coverage-v8` 5.1.2, a juego con Vitest). Ahora mismo: 100 % de líneas y 98,7 % de ramas.

### [2026-11-29] C · Fundamentos visuales (C01)
- **Tokens claros ajustados a AA**: `--signal` `#C74116`, `--stone` `#80612F`, `--ok` `#107244`, `--warn` `#8F5B00` (antes `#E04E1F`, `#8A6A3B`, `#127A4A`, `#9A6200`). El texto blanco sobre el botón coral del modo claro daba 3,98:1. Detalle en `docs/design/DESIGN-SYSTEM.md` §2; lo vigila `apps/web/src/styles/contrast.test.ts`.
- **Tema**: `?theme=dark|light` fuerza el tema sin guardarlo. Guía, entrar/registro y proyector son oscuros por defecto mediante `<RouteTheme theme="dark" />` en sus layouts (y un script en `<head>` para el primer pintado). No uso `usePathname()` en el layout raíz: con Cache Components bloquea el prerender de las rutas dinámicas.
- **Botones**: alto por defecto 48 px (`h-12`), `lg` 56 px, `xl` 64 px; el principal deshabilitado pasa a `--surface-2` (no coral al 50 %).
- **Capturas**: `e2e/specs/ui/visual.spec.ts` corre solo en el proyecto `projector` de Playwright (cada test crea su contexto con tamaño y tema); en CI, solo los estados `core` de `routes.ts`; `pnpm shots` (que ahora apunta a esta spec) los recorre todos. `e2e/specs/shots.spec.ts` de la fase común sigue existiendo, pero ya no lo lanza `pnpm shots`.
- **Playwright MCP** no arranca en la máquina del Humano 1 (pide Google Chrome instalado en `C:\Users\…\Chrome\Application`). La revisión §3.0 se hace con un script local que usa el Chromium de `@playwright/test` (mismas capturas y consola). Si un humano instala Chrome, el MCP vuelve a funcionar sin cambios.

### [2026-11-29] B · Motor Soniox STT + traducción (B04)
- **WebSocket propio (`ws` 8.22) en vez de `@soniox/node`**. El plan lo permite. La documentación del SDK no deja verificar versión ni tipos (npm respondió 403) y no hay clave para probarlo. Con un cliente propio controlamos la clave en la cabecera `Authorization: Bearer` (el `api_key` del mensaje de inicio está obsoleto y se rechazará desde el 15/01/2027), el *keepalive* y el cierre, y se prueba entero contra un servidor falso. `ws` se fija en `~8.22.2` (la 8.23.1 tenía 2 días).
- **Protocolo** (docs.soniox.com, leído el 29/11/2026):
  - El audio va en tramas binarias `pcm_s16le`.
  - Fin del audio: trama de **texto** vacía; se espera a `finished: true` (máx. 3 s).
  - `{"type":"keepalive"}` si pasan 5 s sin enviar nada (el *idle timeout* es de 20 s).
  - `pause()` deja de enviar audio y manda `{"type":"finalize"}` (lo mismo que hace el SDK) para cerrar lo pendiente.
  - Las respuestas que llegan en el mismo instante de la conexión se guardan y se entregan al flujo; no se pierden.
- **Tokens**: `translation_status: "translation"` va a la traducción (sin tiempos). `original`, `none` o ausente (flujo `es`) van al original. `none` = algo que el guía dijo y que Soniox no traduce: cuenta para los tiempos del segmento, no para el texto traducido. `<end>` final es endpoint; `<fin>` (fin de `finalize`) también. Un token original sin tiempos usa el último `end_ms` final.
- **Errores**: la trama `error_code` / `error_type` se convierte en `EngineError` con `retryable` para 408, 413, 500 y 503 (§8.7). Un cierre inesperado del WebSocket es `closed` (reintentable). La reapertura y el paso a `degraded` son B11.
- **Contexto**: `general` (domain, city, topic), `text` (descripción, recortada a 4 000 caracteres por el límite de ~10 000), `terms` sin duplicados y, solo en destinos, `translation_terms` con `source = target` si el término no tiene traducción para ese idioma.
- **Grabación**: `SONIOX_RECORD=1` guarda cada mensaje del servidor (nunca audio) en `apps/translator/test/fixtures/soniox/recorded/<client_reference_id>.jsonl`.
- **`rg_stt_token_latency_ms{stream}`**: recepción − (hora del primer audio enviado + `end_ms`) por token original final.
- **Sin clave** (BLOCKERS B04, issue #21): se publica `engine.soniox.stt.parser`, no `engine.soniox.stt`. Con la clave, en local `STT_ENGINE=soniox-cascade TTS_PROVIDER=mock` ya usa Soniox para STT y el TTS mock hasta B05.

### [2026-11-29] A · Base de datos (A01)
- **Drizzle 0.45 + postgres.js 4** con `prepare: false` (vale para Postgres local y para la URL *pooled* de Neon). Migraciones con el *migrator* de `drizzle-orm` (`pnpm db:migrate` → `packages/db/scripts/migrate.ts`), no con `drizzle-kit migrate`: el mismo código lo usan los tests y la CI.
- **better-auth 1.7.28** (no 1.7.29: tiene menos de un día y pnpm exige `minimumReleaseAge`). Tablas generadas con `pnpm --filter @radioguia/db auth:generate` desde `scripts/auth-gen.config.ts`; las de Better Auth usan `timestamp` sin zona (lo que genera su CLI), las nuestras `timestamptz`.
- **Columna extra `glossary_term.position`** (no está en §7): conserva el orden en que el guía escribió los términos, porque `PUT glossary` los inserta todos a la vez.
- **Índice extra** `broadcast_session (join_code, created_at desc)` para `GET /join/:code` (sesión activa más reciente o última terminada).
- **Seed** con los mismos IDs que el modo simulado (`u1demo000000`, `tourdemo0001`, guía "Lucía"); el glosario se lee de `fixtures/glossary/oviedo.json` (ya existe, no hace falta `seed-glossary.ts`). La contraseña se guarda con `hashPassword` de `better-auth/crypto` en una cuenta `credential`, así que el usuario demo entra con el login normal.
- **Tests con Postgres**: `packages/db/test/schema.test.ts` crea una BD vacía por ejecución, migra desde cero y la borra. Se salta sin `DATABASE_URL` salvo en CI, donde falla. `turbo.json` pasa `DATABASE_URL`, `LIVEKIT_*` y los secretos de CI a `test` con `passThroughEnv` (modo estricto de Turbo 2).

### [2026-11-29] A · Autenticación del guía (A02)
- **Better Auth se crea al primer uso** (`getAuth()` en `src/server/auth.ts`), no al importar: `next build` no necesita secretos ni BD. Las variables se leen con `src/server/env.ts`; fuera de producción hay valores de desarrollo no secretos (`dev-…-not-real`), en producción faltar una es un error.
- **Registro:** Better Auth pide `name`; se usa como `displayName`. El perfil (`guide_profile`, plan `guia`) se crea en el *hook* `user.create.after` y, de respaldo, en el primer `GET /me`. La ciudad se guarda con `PATCH /me` (lo hará `HttpApiClient.signUp` en A07).
- **Sesión de 30 días** con `cookieCache` de 5 min; `minPasswordLength: 8`; `REQUIRE_EMAIL_VERIFICATION=false` por defecto.
- **`/app/**`:** `guideProxy` (en `src/server/guide-proxy.ts`) solo mira si existe la cookie (sin BD) y redirige a `/entrar?next=`. Falta enchufarlo en `src/proxy.ts` (BLOCKERS A02, issue #25).
- **Tests de route handlers** con una BD efímera por fichero (`src/server/testing/test-db.ts`); la CI del job `e2e` ahora ejecuta `pnpm db:migrate && pnpm db:seed` antes de arrancar la web.

### [2026-11-29] A · API de tours y glosario (A03)
- **`POST /tours/clone-demo`** es la ruta principal; `POST /tours/:tourId/clone-demo` (forma de §6.2) existe y llama a la misma función ignorando `:tourId`. Copia el tour del *seed* (`tourdemo0001`) con su glosario; sin *seed*, copia solo los datos del tour (sin glosario).
- **`GET /tours`** no devuelve archivados; `GET/PATCH /tours/:id` de un tour archivado → 404. `lastSessionAt` = `created_at` de su sesión más reciente.
- **Cuota de idiomas** (`PLAN_LIMITS.maxTargetLangs`) en `createTour`, `updateTour` (si cambia `targetLangs`) y `clone-demo` → 402 `QUOTA_EXCEEDED` con `details: { plan, maxTargetLangs }`. Para `free` (no especificado en §7) se usa 5: no traduce de todos modos.
- **`json(data, schema)`** valida la salida: fuera de producción lanza (fallo nuestro → 500 en tests); en producción lo registra y responde.
- **`@radioguia/db`**: el índice no exporta migraciones ni *seed* (leen ficheros del disco y Turbopack no los resuelve); van por `@radioguia/db/migrate` y `@radioguia/db/seed`.

### [2026-11-29] A · Servicio LiveKit (A04)
- **`mintToken`** devuelve `LiveKitCredentials` con `serverUrl = NEXT_PUBLIC_LIVEKIT_URL` (lo que abre el navegador); el token del traductor se acuña con `LIVEKIT_URL` (la que usa el worker). Identidad del proyector: `projector_<12 hex>` aleatorio por token.
- `canPublishSources` viaja en el JWT como `['microphone']` (lo serializa el SDK).
- `listParticipants` de una sala que aún no existe devuelve `[]` (para contar oyentes antes de `start`).
- **Tests contra LiveKit** con `LIVEKIT_IT=1`: el job `e2e` de la CI ejecuta `pnpm --filter @radioguia/web test` con LiveKit, `mock-translator` y Postgres ya arrancados (el job `test` no tiene LiveKit).

### [2026-11-29] A · Sesiones y cliente del worker (A05)
- **Clave del proyector:** 32 bytes en base64url; se devuelve una sola vez en `projectorUrl` (`/p/:id?k=…`) y se guarda su SHA-256 en hex. `projectorKeyMatches` compara en tiempo constante.
- **`qrSvgUrl`** = `/api/v1/sessions/:id/qr.svg?theme=dark|light` (público; solo codifica `joinUrl`). Siempre módulos oscuros sobre fondo claro (`--text`/`--bg` según tema): la cámara de iOS no lee QR invertidos.
- **`customJoinCode`** solo en plan `demo` (si no, 403). Si otra sesión activa **del mismo guía** usa ese código, se termina (`ended_reason = 'replaced'`) y se para su worker; si es de otro guía, 400 `VALIDATION`. Así `demo:create` se puede repetir (A17).
- **`start`**: `scheduled → starting → live`; desde `live`/`paused` repite la llamada al worker (idempotente) para que el vigilante del guía recupere un worker reiniciado; `ending|ended|failed` → 409. El worker recibe `engine: 'soniox-cascade'`, `ttsProvider: 'soniox'` (con `STT_ENGINE=mock` el worker usa sus mocks), `limits.lazyTts = !isDemo`, `captionsOnly` si la cuota del mes está agotada y `callback.baseUrl = NEXT_PUBLIC_APP_URL`. 3 intentos × 1 s; si fallan y la sesión no estaba ya en directo → `failed` y 503.
- **`end`** de una sesión que nunca empezó → `ended` directamente. Si estaba en directo → `ending`, `stop` al worker y temporizador de 30 s de respaldo (en serverless el temporizador puede no sobrevivir: el callback de resumen de A13 es el camino principal).
- **`GET /sessions/:id/summary`** ya responde con lo que haya (`summary` del worker + feedback); A13 añade la recepción del `WorkerSummary`.

### [2026-11-29] A · API pública (A06)
- **`GET /join/:code`**: sesión activa más reciente con ese código; si no hay, la última `ending|ended` cuyo `ended_at` sea de las últimas 2 h (estado `ended` para la pantalla de despedida); si no, 404. `langs = ['es', ...target_langs]`.
- **`POST /join/:code/token`**: el idioma pedido debe ser `es` o uno de la sesión (si no, 400 `VALIDATION`). `SESSION_FULL` a partir de `min(145, maxListeners del plan)` oyentes (`free` = 15).
- **Rate limit** en memoria por instancia (ventana deslizante de 60 s, IP = primera de `x-forwarded-for`): 10/min token, 3/min feedback. Cuenta todas las peticiones, también las que acaban en error. En Vercel es aproximado (cada instancia tiene su contador); suficiente para el concurso.
- **Proyector**: `?k=` obligatorio; sin clave o con clave errónea → 403; el token se da en cualquier estado de la sesión (el proyector muestra también el resumen).
- **Feedback**: sin IP ni identificador; comentario vacío → `null`.

### [2026-11-29] A · Cliente HTTP de la API (A07)
- **`getApiClient()`** devuelve `HttpApiClient` salvo con `NEXT_PUBLIC_MOCK_API=1` (Next lo sustituye en el build del navegador). `isMockApi()` dice lo mismo en `/api/v1/health`.
- **Auth** con `createAuthClient` de `better-auth/client` (mismo origen). `signUp` registra con `name = displayName` y, si viene `city`, hace `PATCH /me`. Errores de Better Auth → `ApiError` (`401/403 → UNAUTHORIZED`, `400/422 → VALIDATION`, resto `INTERNAL`). `me()` devuelve `null` con 401.
- **Errores de red** → `ApiError('INTERNAL', …, status 0)`. Códigos de acceso normalizados (`trim().toUpperCase()`) antes de llamar.
- **Tests** sin servidor: `src/server/testing/in-process-fetch.ts` despacha a los *route handlers* importados con un tarro de cookies.

### [2026-11-29] A · Despliegue (A08)
- **Workflows con puerta:** `deploy-translator.yml` y `db-migrate.yml` comprueban si existe su secreto (`FLY_API_TOKEN`, `DATABASE_URL`); si falta, avisan y terminan en verde, para que `main` no se ponga en rojo antes de que los humanos configuren las cuentas.
- **Imagen del worker** en `push`: variable de repositorio `TRANSLATOR_IMAGE` (`mock` por defecto; A16 la cambia a `real`). En `workflow_dispatch` se elige a mano. `--strategy immediate` (una sola máquina).
- **Imagen del mock**: `node:24-bookworm-slim` (glibc para `@livekit/rtc-node`), instala solo la raíz (tsx) y `@radioguia/mock-translator...`; arranca con `tsx`.
- **Región de Vercel `fra1`** en los ajustes del proyecto, no en `apps/web/vercel.json`: esa ruta no tiene dueño en ownership.json. Si se quiere en el repo, un humano la añade a A.
- **`specs/integration/`** (humo contra producción) solo corre con `E2E_STAGING=1` (`pnpm e2e:staging`); `playwright.config.ts` la ignora en la CI de cada PR.

### [2026-11-29] A · Driver LiveKit del oyente (A09)
- **API REST propia del paquete** (`realtime-client/src/livekit/rest.ts`): `RealtimeProviderProps` (contrato) no admite un `ApiClient`, así que el driver llama a `/api/v1/…` con `fetch` relativo y los esquemas del contrato. Las dependencias (API, `Room`, audio, *wake lock*, reloj) se inyectan para los tests.
- **Audio:** `Room` del oyente con `webAudioMix: true` y volumen con `RemoteAudioTrack.setVolume` (en iOS `HTMLMediaElement.volume` es de solo lectura; sin WebAudio no habría voz original al 15 %). Dos canales con su `<audio>` creado en `start()` (dentro del gesto) y añadido al DOM antes de asignar la pista; `play()` explícito en Safari.
- **Siempre suscrito a `tr-{lang}`** aunque se esté usando la voz original: así se detecta la recuperación (2 s seguidos de audio). La energía se mide con `getRTCStatsReport()` (`inbound-rtp.totalAudioEnergy`), cada 500 ms, sin `AnalyserNode`.
- **Estados derivados** (en este orden): `ended` > `reconnecting` > `audio_blocked` > `paused` > `waiting_guide` > `captions_only` > `degraded` > `live`. `leave()` vuelve a `ready` (se puede volver a entrar).
- **`flag`**: solo en idiomas destino; `seq` = línea actual o último final; 1 cada 5 s.
- **Backfill** ya se pide al conectar y al cambiar de idioma (`backfill.ts`); la reconexión completa con token nuevo y el reloj llegan en A12.
- **Prueba de integración en navegador** pendiente de que C elija el driver por `NEXT_PUBLIC_MOCK_REALTIME` (issue #35); se cubre en los e2e de A14. Los tests de A09 son unitarios con un `Room` falso.

### [2026-11-29] A · Driver LiveKit del guía (A10)
- **Una sola pista de micrófono**: el *preflight* la crea con `createLocalAudioTrack` (§6.6) y `goLive` publica esa misma (`MIC_PUBLISH`: `guide-mic`, `dtx`, `red`, `AudioPresets.speech`). Así el permiso y el nivel se prueban con el micro que luego se emite.
- **Preflight**: `mic_level` (más de −40 dBFS 300 ms seguidos, hasta 10 s), `livekit` (llama a `startSession`, conecta y da el tiempo de conexión en `detail`) y `worker` (`status` live o paused ≤ 8 s) van en paralelo; `wake_lock` solo avisa (`warn`). `ready` si 1–4 están en `ok`; si no, `error` y se puede repetir.
- **`speaking` local**: > −45 dBFS 200 ms para empezar, 400 ms por debajo para terminar (histéresis). `micLevel` = dBFS mapeado de −60..0 a 0..1.
- **Vigilante**: sin `status` 10 s → `worker_down` y `startSession` (idempotente) cada 10 s; el primer `status` lo devuelve a su estado.
- **`end()`**: `ending` → `endSession` → espera `status.ended` ≤ 6 s → para el micro, desconecta y `ended`.
- **Reconexión básica**: `Disconnected` no pedido → token nuevo (`token/guide`) y vuelve a publicar el micro; A12 añade la espera escalonada.

### [2026-11-29] A · Driver LiveKit del proyector y replay (A11)
- **Ruta nueva `GET /api/v1/sessions/:id/projector-info?k=`** → `JoinInfo` (esquema existente; no cambia contratos). El proyector solo conoce el id y la clave, y necesita título, código e idiomas para la portada y el QR antes de que empiece la sesión. Misma comprobación de clave que `projector-token`.
- **Carriles** `es` + `targetLangs` (orden de `JoinInfo.langs`); oyentes por carril desde `status.sourceListeners` y `status.langs[lang].listeners`. `waiting` hasta el primer `status.guide.speaking`, luego `live` aunque el guía calle.
- **Resumen**: con `status.ended` o `showSummary()`, `GET /sessions/:id/summary` (necesita la cookie del guía); si falla (401 en el proyector de la sala), se construye con el último `status` (`summaryFromStatus`).
- **Replay** (`src/replay/replay-player.ts`): `preload()` al abrir el proyector baja `timeline.json` y el WAV del inglés a *blobs*; `startReplay()` desconecta la sala y reproduce con el `TimelinePlayer` del mock. Si `fixtures/demo-replay/timeline.json` no existe todavía (B13), usa la línea de tiempo escrita a mano incluida en el paquete (sin audio). Al terminar → `summary`; `stopReplay()` vuelve a conectar.
- **`/api/v1/replay/[file]`** lee `fixtures/demo-replay/` con lista cerrada de nombres (`timeline.json`, `<lang>.wav`); `outputFileTracingIncludes` en `next.config.ts` y `/*turbopackIgnore*/` en la lectura (si no, Turbopack traza todo el proyecto). `RG_REPLAY_DIR` cambia la carpeta (tests).

### [2026-11-29] A · Reconexión y continuidad (A12)
- **`Reconnector`** (`realtime-client/src/livekit/reconnect.ts`): tras `Disconnected` con motivo ≠ `CLIENT_INITIATED`, intentos a los 0,5 / 1 / 2 / 4 / 8 s y luego cada 10 s, solo con la pestaña visible y la red disponible; `kick()` reintenta ya al volver la red o la pestaña. Cada intento pide token nuevo (oyente: mismo `anonId`; guía: `token/guide`, y vuelve a publicar el micro). `reconnectAttempt` cuenta los intentos y vuelve a 0 al conectar. Un 409 del token del guía (sesión terminada) para la secuencia.
- **Estados** del oyente: `offline` (evento `offline` del navegador) > `backgrounded` > `reconnecting` (LiveKit reconectando o secuencia en marcha). Los subtítulos se conservan durante el corte.
- **`backgrounded`**: al volver a `visible`, si la sala no está conectada o el navegador no deja reproducir (`canPlaybackAudio`), hasta que el oyente toca (`resumeLocal` → `startAudio`, *wake lock* y reintento si hace falta).
- **Reloj**: 5 `rg.ping` al conectar y cada 60 s; gana la muestra de menor RTT; el offset se aplica a `atMs` de los subtítulos nuevos.
- **Backfill** al conectar, al reconectar (también tras la reconexión rápida de LiveKit) y al cambiar de idioma; deduplica por `seq`. El worker real aún no registra `rg.captions.backfill` ni `rg.ping` (el `mock-translator` sí): sin respuesta, se sigue sin backfill y con offset 0.
- Las pruebas e2e (`context.setOffline`, reinicio del worker) van en A14, cuando las pantallas usen el driver LiveKit (issue #35).

### [2026-11-29] A · Endpoints internos, webhook y consumo (A13)
- **Minutos-idioma** = duración de la sesión × idiomas que llegaron a sintetizar voz (`langs[x].ttsSeconds > 0` en el `WorkerSummary`), a `usage_month` del dueño, mes UTC del momento en que llega el resumen.
- **Resumen idempotente**: se guarda solo si `summary` estaba vacío (`UPDATE … WHERE summary IS NULL`); los reintentos del worker no duplican consumo ni transcripción. La transcripción (`transcript_segment`) solo si `tour.save_transcript`. El borrado a los 30 días queda pendiente (cron) — no afecta a la demo.
- **Webhook**: `WebhookReceiver` con `LIVEKIT_API_KEY/SECRET`; firma inválida → 401. `participant_left` de `translator` con la sesión `live|paused` → `start` al worker (3 × 1 s); `room_finished` → `ended` si no lo estaba. Responde `{ ok, outcome }`.
- **Métricas** de una sesión inexistente → 404; `sessionId` del cuerpo distinto del de la URL → 400.

### [2026-11-29] A · E2E de tiempo real (A14)
- **`?rt=livekit|mock`** en la URL fuerza el driver de `@radioguia/realtime-client` (si no está, manda la prop `driver`). Permite probar los drivers LiveKit con las pantallas actuales mientras `realtime-root.tsx` (de C) siga en `mock` (issue #35), y depurar en un móvil real sin redesplegar.
- **Arnés** (`e2e/harness/api.ts`): cada test registra un guía nuevo, crea tour (`en`, `fr`, `de`) y sesión por la API, y la abre (el `mock-translator` del job e2e entra en la sala y reproduce la línea de tiempo en bucle). Los selectores usan `getByTestId(...).filter({ visible: true })` (Next 16 deja copias ocultas de la ruta: issue #38). `testids.ts` lista los `data-testid` que A usa.
- **Escenarios**: E2+E3 (`listener-android`, `listener-ios`), E4 (`listener-android`, `context.setOffline` 5 s), E6 + replay sin red (`projector`), E7 (código inexistente y `scheduled`; la sala llena se prueba en la API), guía con micro falso (`guide`). E1 y E5 dependen de las pantallas de C.

### [2026-11-29] A · Prueba de carga (A15)
- **`tools/loadtest`**: bots con `@livekit/rtc-node` que piden token por la API pública (como un móvil), se suscriben solo a su pista y miden unión, primera trama con energía (RMS > 200 en int16), huecos (pausas de 200 ms a 1,5 s entre tramas con energía; las pausas más largas son silencio del guía), finales por minuto, retraso de subtítulos (con offset de `rg.ping`) y reconexiones. Tras una desconexión no provocada el bot vuelve a entrar (5 intentos con espera exponencial) y cuenta la recuperación hasta la primera trama con energía.
- **Caos**: cada minuto, `ceil(0,2 × n)` bots conectados se cortan en un instante al azar del minuto; uno de cada dos cortes lo fuerza el servidor (`removeParticipant`, si hay `LIVEKIT_API_KEY/SECRET`) y el resto es un cierre abrupto del bot. No se corta nada en los últimos 15 s.
- **Rate limit en la nube**: 40 bots desde una sola máquina chocarían con el límite de 10 tokens/min por IP. Con `LOADTEST_BYPASS_KEY` definida en la web (secreto; un humano la pone solo durante la prueba de Cloud y la quita después) y la misma clave en la cabecera `x-loadtest-key`, el token de oyente no cuenta para el límite. En local basta con un `x-forwarded-for` distinto por bot.
- **CPU del worker**: `rg_process_cpu_seconds_total` (o `process_cpu_seconds_total`) de `/metrics` al principio y al final, dividido por `--worker-cpus` (2 en `shared-cpu-2x`). El `mock-translator` no la publica: queda «n/d» y no cuenta como fallo.
- **Workflow manual `Loadtest`** (`.github/workflows/loadtest.yml`): LiveKit `--dev`, `mock-translator`, Postgres y la web en el runner; crea una sesión con `tools/loadtest/src/setup-session.ts` y deja el informe como artefacto. Esta máquina no tiene Docker, así que el informe «local» se obtiene ahí (solo se puede lanzar cuando el workflow esté en `main`).

### [2026-11-29] A · Herramientas de demo (A17)
- `pnpm demo:create -- --code OVIEDO [--api …]`: entra como `demo@radioguia.test` (contraseña de `SEED_DEMO_PASSWORD`), crea la sesión con `isDemo` y el código fijo sobre el tour del *seed* (la API termina la anterior con ese código, así que se puede repetir) e imprime código, enlaces de oyentes, proyector (con su clave) y consola, y el QR en la terminal. El *prewarm* lo lanza la API al crear una sesión `isDemo`.
- `pnpm demo:end`: termina la sesión activa con ese código. `pnpm demo:health`: web (y que no esté en modo simulado), worker (`/healthz`, avisa si es el mock), LiveKit, BD (login del usuario demo), sesión de demo activa, QR y resumen; sale con 1 si algo falla.
- La API se toma de `--api`, `DEMO_API_URL` o `NEXT_PUBLIC_APP_URL`. El job e2e de la CI ejecuta `demo:create` dos veces y `demo:end` con el usuario demo del *seed*.
