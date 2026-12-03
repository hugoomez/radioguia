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

### [2026-11-29] C · Componentes de marca (C02)
- **`SpeakingWave` hecha a mano** con Motion (5 barras, solo `scaleY`/`opacity`): `agent-audio-visualizer-bar` de Agents UI pide un color hex y no acepta `var(--lang-xx)`, así que no seguiría el tema claro.
- **Tilde del logo en `--stone`**, no en coral: el coral queda reservado para EN DIRECTO y la acción principal (DESIGN-SYSTEM §2).
- **`CaptionStack`**: todas las líneas al mismo tamaño y solo cambia la opacidad (1 / 0,6 / 0,4 / 0,25); reducir el tamaño de las anteriores provocaba un salto al pasar de actual a historial. La más antigua se desvanece con una máscara en vez de cortarse.
- **`SignalRings`**: radios separados ≥ 9 px (`ringRadii`); con el mismo número de oyentes dos idiomas tenían el mismo radio y uno tapaba al otro.
- **`QrPanel`** dibuja el QR con `qrcode.create()` en un único `path` (rachas horizontales) en vez de `toString('svg')` + `innerHTML`.
- **`NumberTicker`** (Magic UI) formatea en `es-ES` por defecto (coma decimal) y hereda el color del texto.

### [2026-11-29] A · Cliente HTTP de la API (A07)
- **`getApiClient()`** devuelve `HttpApiClient` salvo con `NEXT_PUBLIC_MOCK_API=1` (Next lo sustituye en el build del navegador). `isMockApi()` dice lo mismo en `/api/v1/health`.
- **Auth** con `createAuthClient` de `better-auth/client` (mismo origen). `signUp` registra con `name = displayName` y, si viene `city`, hace `PATCH /me`. Errores de Better Auth → `ApiError` (`401/403 → UNAUTHORIZED`, `400/422 → VALIDATION`, resto `INTERNAL`). `me()` devuelve `null` con 401.
- **Errores de red** → `ApiError('INTERNAL', …, status 0)`. Códigos de acceso normalizados (`trim().toUpperCase()`) antes de llamar.
- **Tests** sin servidor: `src/server/testing/in-process-fetch.ts` despacha a los *route handlers* importados con un tarro de cookies.

### [2026-11-29] C · Entrada del oyente (C04)
- **La sesión del oyente vive en el layout** `(listener)/l/[code]/layout.tsx` (`ListenerSession`): la comparten la entrada y el reproductor, así que el audio y los subtítulos siguen al navegar a `/escuchar`. El hook se monta solo en el cliente, cuando se conoce el idioma preferido (`?lang` > `localStorage` `rg.lang` > `navigator.languages` > `en`); hasta entonces, el esqueleto. Por eso las dos páginas llevan `export const instant = false` (si no, Next avisa en desarrollo de que el segmento no se pudo validar).
- **Metadatos estáticos** en `/l/[code]`: con Cache Components, leer `params` en `generateMetadata` bloquea el prefetch y el marcador `connection()` no lo evitó. El título del tour se pone en la pestaña desde el cliente. La vista previa al compartir el enlace es genérica.
- **El título del tour no se traduce** al elegir idioma (la API no da títulos traducidos; es un nombre propio). Se traducen todos los demás textos con un fundido de 220 ms.
- **Elegir idioma antes de empezar** llama a `actions.setLang()` en estado `ready`; el driver real debe aceptarlo antes de `start()` (lo dice `api.ts`: `setLang` no pide estar conectado).
- **Selectores de pruebas** del plan C §3.2 en las pantallas (`join-title`, `lang-option-{lang}`, `start-listening`, `caption-current`, `player-status`…) y, en un bloque oculto, los del humo de la fase común (`listener-status`, `current-caption`) más `listener-lang`.
- **"Mantén la pantalla encendida"** se muestra en iOS y en cualquier navegador sin Wake Lock API.

### [2026-11-29] C · Reproductor del oyente (C05)
- **Next 16 conserva oculta la pantalla anterior** (`<Activity>`): tras pasar de `/l/[code]` a `/escuchar`, los selectores de la entrada (`lang-option-*`, `start-listening`) siguen en el DOM, ocultos. En los e2e hay que acotar (`getByRole('dialog').getByTestId(…)`) o usar `toBeVisible`.
- **"Leer subtítulos en voz alta"**: la pila de subtítulos tiene siempre `aria-live="off"`; con la opción activada, una región `sr-only` con `aria-live="polite"` recibe solo el último final (no los parciales).
- **Alto contraste** redefine `--bg`, `--surface`, `--text` y `--text-muted` en el `<main>` del reproductor (negro puro/blanco, o al revés en modo sol). **Modo sol** fuerza el tema claro con `<RouteTheme theme="light" />` mientras está activo.
- **Ajustes de lectura** (modo sol, alto contraste, voz alta) en una hoja aparte (botón "Aa"); A−/A+ siguen a la vista. Todo en `localStorage` (`rg.player`).
- **Volumen**: el `Slider` de shadcn pasa a `--text` (antes coral) y con un *thumb* de 20 px y zona táctil de 44 px.
- **"Toca para escuchar"**: si se abre `/escuchar` directamente (sin pasar por la entrada), la misma capa de `audio_blocked` pide el toque que llama a `start()`.

### [2026-11-29] C · Panel del proyector (C07)
- **Vista ≠ estado**: el proyector enseña `waiting`, `live` o `summary`. `connecting` y `error` no tienen pantalla propia: se mantiene la última vista buena y el `LiveDot` pasa a ámbar ("Reconectando…"); la explicación solo en la capa `D` (BRIEFING §10). La tecla `Q` fuerza QR grande / carriles hasta que el estado real cambie de `waiting` a `live`.
- **Texto mínimo a 720p**: subtítulos a `clamp(28px, 3.7vh, 40px)` (40 px a 1080p, 28 px a 720p); la *sparkline* de retraso solo se dibuja por encima de 1600 px de ancho (a 1280 no cabe junto al medidor).
- **Foco de coste (tecla C)**: capa opaca (con transparencia, los carriles de detrás competían con la cifra); la barra de Radioguía en `--stone` (no coral: no es EN DIRECTO ni una acción).
- **Capa D**: `ProjectorState` no expone RTT ni `reconnectAttempt`; se muestra lo que hay (estado, worker, alerta, guía, retraso/p95/cola/velocidad por idioma, coste, error) y una nota. Si hacen falta, PR `contract/*`.
- **Selectores**: `projector-lane-{lang}` (plan C §3.2) dentro de `lane-{lang}` (humo de la fase común); `projector-status` en el bloque oculto.

### [2026-11-29] C · Panel, asistente y glosario del guía (C09)
- **Nuevo tour**: el paso 1 crea el borrador (`createTour` exige al menos un idioma: se crea con en/fr/de recortado al plan) y pasa a `/app/tours/[id]?paso=idiomas`, donde todo se guarda solo (`useAutosave`: espera 700–900 ms sin cambios y guarda solo si difiere de lo último guardado; un único *toast* "Guardado" que se reemplaza).
- **Glosario**: lista editable (en escritorio, rejilla con cabecera; en móvil, una tarjeta por término con el idioma encima de cada traducción). Duplicados insensibles a mayúsculas, tildes y espacios: se marcan y no se guardan. "Cargar términos de Oviedo" usa `OVIEDO_GLOSSARY` de `src/lib/mock-data.ts` (de A; solo lectura). Borrar con *toast* "Deshacer".
- **Selector de voz y "Escuchar muestra"** (G3) quedan para C18 (`/api/v1/voices/preview` es un extra de A/B).
- **Revisión del estado vacío** en modo simulado: `/app?mock=empty` (solo con `NEXT_PUBLIC_MOCK_API=1`).
- **Una acción principal**: con un solo tour, "Preparar emisión" de la tarjeta es coral y "Nuevo tour" va en contorno; con varios tours, las tarjetas usan el botón secundario.

### [2026-11-29] C · Preparar emisión (C10)
- **La sesión del guía vive en el layout `(guide)`** (`GuideBroadcastProvider`): "Preparar emisión" crea la sesión (`createSession`; en el plan demo con `customJoinCode: 'OVIEDO'`), la activa y `useGuideBroadcast` queda montado mientras se pasa a `/app/directo/[id]`, así que la conexión, el micro y la comprobación no se repiten. El estado se publica en un almacén con `useSyncExternalStore` (no re-renderiza el layout entero).
- **La comprobación previa se lanza sola** al abrir la pantalla, 400 ms después de que el hook esté en `idle` (el estado inicial del driver también es `idle`: lanzarla antes pisaba el escenario simulado).
- **Error de permiso**: además de `checks[mic_permission].state === 'fail'`, se trata como tal `state.error.code === 'MIC_PERMISSION'` (así lo da el mock `?mock=error`). Ayuda por navegador (Chrome, Safari en iPhone, Firefox).
- **El QR de pantalla completa** usa `QrPanel hero` con el código a `clamp(48px, 11vw, 96px)` (a 96 px no cabía en un móvil).

### [2026-11-29] C · Consola en directo (C11)
- **Banner de retraso**: se muestra con `session.alert === 'lag_high'` y, de respaldo, si algún idioma pasa de `LAG.amberMaxMs` durante más de `LAG.guideAlertAfterMs` (3 s). Un solo banner a la vez, por prioridad: worker caído > reconexión > terminando > pausa > micro silenciado > retraso.
- **Llegada directa a `/app/directo/[id]`** (recarga): se activa la sesión con el título de `sessionSummary` y, en modo simulado, el código `OVIEDO`. Con la API real el QR queda deshabilitado si no se pasó por "Preparar emisión" (la API no tiene `GET /sessions/:id`); si hace falta, `contract/*`.
- **"Escuchar un idioma"** es un menú con los idiomas de la sesión (`actions.monitor`).
- Con el estado `ready` (venir de la comprobación con el micro sin publicar) la consola llama a `goLive()` una vez.

### [2026-11-30] C · Resumen de la sesión (C12)
- **Gráfico del retraso en el tiempo** (`LagChart`, SVG propio): `SessionSummary` no trae la serie; en modo simulado se calcula de los `status` de la línea de tiempo de la demo (`@radioguia/realtime-client/demo-timeline`, importación dinámica). Con la API real no se dibuja hasta que A exponga la serie (`api.metrics`); la tabla p50/p95 por idioma sí está siempre.

### [2026-11-30] C · Landing, versión corta (C13)
- **Precios**: el documento del plan de empresa no está en el repo. Uso lo que sí está: Gratis (sin traducción), Guía 39 €/mes con 5 h de traducción (BRIEFING §8.9) y hasta 3 idiomas (§2.2 G3); Empresa "Hablemos" (hasta 5 idiomas). Un humano debe confirmar cifras (BLOCKERS C).
- Versión corta: cabecera, *hero* con el móvil dibujado (la misma frase de la demo en en/fr/de/it con fundido y desenfoque), "Cómo funciona" (guía → traducción → turistas con `animated-beam` en tonos de la marca, no el morado por defecto) y precios. "Para quién", comparación de costes, FAQ e imagen OG quedan para la versión completa (EXTRA).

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
### [2026-11-29] B · Motor Soniox TTS y carril de voz (B05)
- **Protocolo** (docs.soniox.com, *TTS WebSocket API*, leído el 29/11/2026), con el mismo cliente `ws` que B04:
  - una conexión por idioma (clave en `Authorization: Bearer`), abierta en `warm()`/`prewarm` o al primer segmento;
  - un *stream* por segmento: configuración `{ model: 'tts-rt-v2', language, voice, audio_format: 'pcm_s16le', sample_rate: 24000, speed, stream_id, client_reference_id }` y un único mensaje de texto con `text_end: true`;
  - el audio llega en JSON (`audio` en base64) hasta `audio_end` y `terminated`;
  - abortar manda `{ stream_id, cancel: true }`;
  - `{ keep_alive: true }` cada 20 s sin streams (la conexión se cierra a los ~40 s sin mensajes);
  - si no llega nada de un stream en 8 s, se da por fallido (`stalled`) y se cancela;
  - una caída de la conexión hace fallar los streams activos y el siguiente reconecta.
- **`speed` se limita a 0,7–1,3** (rango de Soniox). El contrato admite 0,6–1,5 en `caption.audio.speed`, pero B07 nunca pedirá más de 1,30.
- **Voz**: `tour.voices[lang] ?? DEFAULT_TTS_VOICE ?? 'Adrian'`. 'Adrian' es la voz del ejemplo de la documentación; la definitiva la eligen los humanos en B14.
- **`TtsLane`** (`src/audio/tts-lane.ts`):
  - cola por `seq`; máximo 2 síntesis en vuelo; el audio del segmento k+1 se guarda hasta que k termina, así que el orden en la pista es estricto;
  - `plannedStartMs` = cuándo se empuja su primer trozo + cola de la pista en ese momento;
  - `queuedMs()` = pista + lo ya sintetizado sin empujar + estimación (15 caracteres/s ÷ `speed`) de lo que aún no ha empezado; es lo que B07 usará como `queuedAudio`.
- **Errores de TTS** (§8.6):
  - reintento inmediato una vez, pero solo si aún no ha sonado nada del segmento (no repetir audio);
  - al segundo fallo el idioma pasa a `degraded`: `status` publica `mode: 'degraded'`, `ttsActive: false` y `alert: 'engine_error'`, y los segmentos salen como subtítulo sin `audio`;
  - una sonda (una síntesis corta) reintenta con espera 1, 2, 4… 60 s y vuelve a `normal` sola.
- **Re-muestreo** en `src/audio/resample.ts` (24 → 48 kHz con `AudioResampler` MEDIUM). `LangPublisher` lo usa al encolar.
- **`tools/latency --listen <lang>`** (`pnpm --filter @radioguia/latency listen -- --session <id> --listen en`): entra como oyente, imprime los finales y vuelca `tr-<lang>` a `tools/latency/tmp/received-<lang>.wav` (ignorado por git). El banco de retraso sigue siendo B08.
- **Límite de Soniox de 3 streams TTS simultáneos por organización**: insuficiente para la demo (BLOCKERS B05, issue #27).
- **Sin clave**: se publica `engine.soniox.tts.parser`; `engine.soniox.tts` y `worker.firstsound` se publicarán tras la prueba real.

### [2026-11-29] C · Arreglo del tema por ruta (C01)
- `RouteTheme` ya no cambia el estado de `Providers`: mantiene `data-theme` en `<html>` directamente (y lo repone con un `MutationObserver` si next-themes lo cambia). Cambiar el estado de la raíz durante la hidratación hacía que React pintara dos veces el segmento de `/p/[sessionId]`, que llega por *streaming*: el e2e de humo veía dos `projector-status` y `main` estaba en rojo desde C01. Reproducido y verificado con `next build` + `next start` (humo 8/8). `?theme=` funciona igual, también sin estado.

### [2026-11-29] B · Varios idiomas, TTS perezoso y precalentado (B06)
- **Glosario**: `fixtures/glossary/oviedo.json` ya existía desde la fase común con los 23 términos de §8.3, y valida con `GlossaryTermInputSchema`. Va dentro de un sobre `{ v, name, source, terms }` en lugar del `GlossaryTermInput[]` suelto que dice el plan. Se deja así: el *seed* de A (`packages/db/src/seed.ts`) y `apps/web/src/lib/mock-data.test.ts` ya lo leen con ese formato.
- **TTS perezoso** (`src/session/LazyTts`, lógica pura):
  - `lazyTts: true` → un idioma tiene voz desde su primer oyente (atributo `lang`) y la pierde tras 2 min sin oyentes; si vuelve alguien antes, no se cierra;
  - `lazyTts: false` (demo) → todos con voz desde el inicio;
  - `captionsOnly` → nunca hay voz.
  - Al abrirse se crea el `TtsLane` del idioma; al cerrarse, lo pendiente sale como subtítulo y la pista se queda en silencio (sigue publicada, para que la suscripción sea inmediata).
  - Un idioma sin voz publica `mode: 'off'` y `ttsActive: false` en `status`; los subtítulos no cambian.
- **`prewarm`** (`src/session/prewarm.ts`): los flujos de STT ya se abren al entrar en la sala. `prewarm` abre la conexión TTS de **todos** los idiomas configurados (también los perezosos, como pide §10.1) y sintetiza "Ok." por idioma, descartando el audio (no va a la pista). Cada idioma tiene un plazo de 5 s y uno que falle no bloquea a los demás. Si la web llama a `prewarm` antes de que el worker esté en la sala, se ejecuta justo después de entrar.
- **Pruebas de integración**: utilidades comunes en `apps/translator/test/integration/helpers.ts` (oyente de prueba que mide la voz por pista, `fake-guide`, tokens).

### [2026-11-29] B · Controlador de retraso, condensación y status (B07)
- **`LagController`** (`packages/pipeline/src/lag-controller.ts`), §8.5 tal cual:
  - previsto = (ahora − srcEnd) + cola + TTFB (EMA α = 0,3; arranca en 250 ms);
  - N0–N4 con límites inferiores 0/2000/3000/4500/7000 ms (los dos últimos, `LAG.amberMaxMs` y `LAG.dropAboveMs` de los contratos) y velocidades 1,00/1,10/1,20/1,30, y 1,15 tras resincronizar.
  - **Histéresis**: subir es inmediato; para bajar hacen falta 2 segmentos seguidos 500 ms por debajo del límite inferior del nivel actual, y entonces se baja directamente al nivel que toque (no de uno en uno).
  - **N4**: la cola se vacía (`TtsLane.resync()` → `LangPublisher.clear()`, que llama a `AudioSource.clearQueue()`); lo pendiente sale como subtítulo con `audio.skipped = true` (`durationMs: 0`) y el segmento actual suena a 1,15. Después, el nivel se recalcula con la cola vacía.
  - **`lag_high`**: N3 o más durante > 3 s; se apaga al bajar a N1 o menos. Se evalúa también entre segmentos, con el sondeo del `status`.
- **Recorte de silencios** (`silence.ts`): N1 deja 80 ms en cada borde; N2/N3, 20 ms (máx. 40 ms entre segmentos). Solo bordes: las pausas internas (comas) no se tocan. No se usa `reduce_silence` de Soniox: la documentación lo ofrece solo en modelos con `supports_silence_reduction` y no está confirmado para `tts-rt-v2`.
- **Condensación** (`condense.ts`), solo en N2/N3:
  - muletillas iniciales por idioma, repeticiones inmediatas ("the the") y frases de relleno entre comas ("as I said");
  - no toca nada que se solape con un término del glosario (en español o su traducción) y, si una cifra cambiara, deja el texto original;
  - **la voz dice el texto condensado; el subtítulo muestra el original**;
  - métrica `rg_condense_saved_chars_total{lang}`.
- **`status`** (`apps/translator/src/session/status-publisher.ts`): sondeo cada 100 ms; publica a 1 Hz y además en cuanto cambian `state` o `alert`, y al cambiar oyentes, micro o modo.
  - `mode`: `catchup` en N2+, `degraded` / `off` / `captions_only` como en B05/B06.
  - `speed`: la del último segmento encolado.
  - `lagP50Ms`/`lagP95Ms`: ventana de 60 s (`stats.ts`, percentil por rango más cercano). El resumen usa los totales de la sesión, y `droppedSegments` = segmentos `skipped`.
  - Si coinciden, `engine_error` tiene prioridad sobre `lag_high`.
  - Métrica `rg_lag_level{lang}`.
- **Segmentador**: `createSegmenter({ thresholds })` permite cambiar `clauseMinChars`, `maxChars`, `silenceMs` y `partialThrottleMs` (para el ajuste de B15). Los valores por defecto siguen siendo los de §8.4.
- **Pruebas con reloj simulado** (`packages/pipeline/test/sim.ts`): un simulador determinista (generador congruencial con semilla) de habla, retraso de Soniox, TTFB con 2 síntesis en vuelo y pista única. Los 5 escenarios de §12.2 pasan.
- **Regresión de 3 min**: usa las longitudes reales de los segmentos de la demo (texto traducido de `fixtures/captions/demo-catedral.json` pasado por el segmentador) y **no consigue p95 < 3 s** (en/fr 3,7–4,6 s). Se vigila la línea base (p95 < 5 s, máx. < 6 s, sin N4, p50 < 2 s, velocidad media ≤ 1,15). El objetivo queda como `it.fails` (BLOCKERS B07, issue #55). No se ha "maquillado" el modelo para que pase.

### [2026-11-30] C · Pulido para el vídeo (C16)
- **Subtítulos**: las líneas anteriores se pintan siempre en `--text-muted` (además de la opacidad 0,6/0,4/0,25). Con el parcial actual en `--text-muted` y el final anterior en `--text` al 60 %, la frase en curso se veía menos que la ya cerrada.
- **Retraso 0 = sin datos**: `LagMeter` y el indicador del reproductor tratan `lagMs ≤ 0` como "—" (al empezar la sesión mostraban "0,0 s" en verde).
- Recorrido del guion en modo simulado (registro → panel → preparar emisión → consola → terminar → resumen; oyente en francés; proyector `waiting` → `live` → `C` → `S`): sin errores de consola; la batería de capturas (40 combinaciones `core`) y los e2e de `specs/ui` pasan en los cuatro proyectos.

### [2026-11-30] C · Accesibilidad y rendimiento (C15)
- **El oyente carga el tiempo real con `import()`** (`RealtimeListener.tsx`, el único módulo de la zona que importa `@radioguia/realtime-client`): fuera del JS inicial van `livekit-client` y el driver. Mientras, el estado de la entrada sale de `GET /api/v1/join/:code` (404 → `not_found`, 5xx o red → `offline`, sin `RTCPeerConnection` → `unsupported`). En modo simulado y en `/escuchar` se carga enseguida. Informe con cifras en `docs/design/C15-a11y-rendimiento.md`.
- **Copias sin zod** de `LANG_META`, `LAG` y el patrón del código en `components/brand/constants.ts` (test de igualdad con los contratos).
- Accesibilidad 100 en `/`, `/l/OVIEDO` y `/l/OVIEDO/escuchar`; rendimiento por debajo del objetivo (DEBT, prioridad alta).

### [2026-11-30] C · PWA (C17, extra)
- `manifest.ts` (abre en `/app`, `standalone`, colores de la marca) e `icon.tsx` (512 px con `ImageResponse`: la "í" con los arcos de señal). No hay `apple-icon.tsx` (no está en las rutas de C en `ownership.json`; iOS usa `/icon`) ni *service worker*: la pantalla "sin conexión" de la consola queda fuera (la consola ya avisa con el banner de reconexión).

### [2026-11-30] C · Revisión visual con Superdesign, dataviz y UI/UX Pro Max (C19)
- **Superdesign**: reproducción fiel + 2 variantes de proyector, reproductor y consola (proyecto "Radioguía — proyector, reproductor y consola", modelo Gemini 3.1 Pro). Elegidas: proyector A, reproductor A con rótulos, consola A. La iteración de refinado se quedó sin créditos (no se pagan); el refinado se hizo directamente en código con la misma dirección.
- **Dirección "nada de plantilla"**: menos cajas y más tipografía. Proyector como programa de mano (columnas separadas por filetes, idioma en Instrument Serif 64 px, pie escrito como una frase, el coste como protagonista); consola con una frase en serifa que responde a "¿puedo seguir hablando?" (`consoleStatus`: "Sigue hablando." / "Espera un momento: el francés aún suena." / "Haz una pausa breve."…) en lugar de banners; reproductor como subtítulos de cine (regla del color del idioma junto a la línea actual, idioma en serifa cursiva, una fila de cuatro controles con rótulo; volumen, voz original y bolsillo en "Más"; tamaño de letra en "Lectura").
- **Línea actual siempre legible**: parcial en `--text` al 78 % (antes `--text-muted`), final en `--text`; las anteriores en `--text-muted`.
- **dataviz**: el validador da ΔE 2 (deuteranopía) y 12 (visión normal) entre `--lang-en` y `--lang-fr`. En chips, carriles y anillos van siempre con el endónimo; en el gráfico de retraso se añade segunda codificación (trazo por idioma), nombres al final de cada línea y *tooltip* con cruz.
- **UI/UX Pro Max** (nextlevelbuilder/ui-ux-pro-max-skill) usado solo como lista de comprobación (sin instalarlo ni usar su generador de sistemas de diseño, que sustituiría la identidad). **taste-skill** descartado para estas pantallas: está pensado para webs de empresa y se instala con un *hook* de parada global.

### [2026-11-29] B · Banco de pruebas de retraso (B08)
- **`tools/latency`** (`pnpm latency -- --local …`; tubería mock con `pnpm --filter @radioguia/latency mock`):
  - crea la sala con `RoomServiceClient` y la sesión con `POST /v1/sessions/:id/start` (`lazyTts=false`);
  - si el worker no responde, arranca uno local;
  - lanza `tools/fake-guide` con el WAV, conecta un colector por idioma, un oyente `es` (voz original) y N oyentes de carga;
  - al terminar lee el TTFB del `/metrics`, para la sesión y escribe `docs/reports/latency/<AAAAMMDD-HHMM>-<sha7>-<etiqueta>.md|.json`.
  - Sale con código 1 si no se cumple §8.5. Con `--engine mock`, solo si falla la tubería.
- **Retraso medido** = inicio real del audio recibido en `tr-{lang}` − `srcEndMs`.
  - El inicio es el primer arranque de voz (−45 dBFS, ≥ 120 ms de silencio antes, ≥ 40 ms de voz) en [previsto − 400 ms, previsto + 2 s].
  - Si el segmento va pegado al anterior (cola sin hueco) y en el instante previsto ya suena, se toma el previsto (`contiguous`); si no se detecta nada, `planned`. El informe dice cuántos de cada.
  - No se graba el audio, solo la envolvente de energía cada 10 ms.
- **Voz original**: correlación de la envolvente del WAV enviado con la de `guide-mic` recibida, tomando como cero la línea "publicando" de `fake-guide`.
- **Reloj**: `rg.ping` (la muestra de menor RTT de 5, §6.5). El worker aún no lo atiende (B10), así que en local el desfase es 0 (misma máquina, `same-host`), y el informe lo dice.
- **Oyentes de carga**: los pone el propio banco (oyentes mínimos que solo se suscriben a su pista, repartidos entre `es` y los destinos), porque `tools/loadtest` de A (A15) aún no existe. El plan §2 lo prevé ("el *bot* mínimo de `tools/latency`").
- **`--api`** (crear la sesión por la API pública con el usuario demo): todavía no; solo `--local`.
- **`pnpm latency:mock` en la raíz**: el `package.json` raíz es de A. De momento, `pnpm --filter @radioguia/latency mock`.
- **Monólogo sintético** (`tools/latency/scripts/make-synthetic-monologue.ts`): unos 2 600 caracteres sobre Oviedo (≈ 3 min a 14 caracteres/s), con términos del glosario y frases de longitud variada, generados con Soniox TTS en español a 24 kHz y pasados a 16 kHz. Se guarda en `fixtures/audio/monologo-es-3min-sintetico.wav`, y el banco lo usa si falta la grabación humana. Para poder sintetizar en español, `TtsOptions.lang` del worker admite ahora `es`.
- **Hora del informe**: la cabecera va en UTC (`startedAt`) y el nombre del fichero en hora local.
- **Primera ejecución (tubería, motores mock, 45 s, 3 idiomas, 5 oyentes)**: voz original 90 ms; p50 0,36–0,66 s; p95 en 3,4 s, fr 2,1 s y de 2,5 s; ningún `skipped`. El p95 del inglés por encima de 3 s, incluso con motores mock, confirma lo que vio la simulación de B07 (issue #55). No es el informe real: falta la clave de Soniox (issues #21 y #27). **No se publica `bench.latency`** hasta tener el primer informe real con 3 idiomas y 30 oyentes.

### [2026-11-29] B · Medidor de coste e informe de coste por tour (B09)
- **`packages/pipeline/src/cost.ts`**: fórmula de §8.9 con `PRICING` de los contratos.
  - **STT**: horas de flujo abiertas × 0,12.
  - **TTS**: horas de audio generado × 0,70, o caracteres × 50 $/M con Cartesia. `mock` se valora como Soniox para que el banco dé cifras comparables.
  - `CostMeter` separa **precalentado** y **directo**. El directo empieza cuando la sesión está `live` **y** el micro del guía está publicado (§8.9). Un flujo que se cierra y se reabre suma todos sus tramos.
  - `estimateTour` (tour tipo: 2,82 $; Cartesia: 8,22 $), `costPerSpokenHourPerLang` (0,82 $) y `monthlyPlanCostUsd` (plan Guía: 8,8 $).
- **Worker** (`src/session/cost-meter.ts`, `SessionCost`):
  - abre y cierra los flujos en el contador al conectar y desconectar (`es` + destinos);
  - suma la voz de cada segmento que suena y la frase del precalentado (ahora `prewarmTts` devuelve `audioMs`);
  - `status.costUsd` = **solo directo** (el proyector), redondeado a 0,0001 $;
  - `WorkerSummary.costUsd` = **directo + precalentado** (lo que se gasta de verdad);
  - `rg_cost_usd_total{component=stt|tts|prewarm}` como contador (suma la diferencia en cada `status`).
- **Informe de coste por tour** (`tools/latency/src/cost-report.ts`): se añade al final de cada ejecución del banco, en lugar del antiguo "(ver B09)", con la estructura del plan:
  - coste medido (flujos × horas, horas de voz por idioma);
  - extrapolación al tour tipo con la proporción voz/hablado medida;
  - estimación del briefing y coste por oyente (10/30/60);
  - coste por hora hablada e idioma;
  - margen del plan Guía.
  - Las horas de STT salen de la duración de la sesión (de `start` a `stop`, incluidos los 8 s finales) y las de TTS de la suma de `audio.durationMs` de los finales que sonaron. Se muestra también el último `status.costUsd` del worker para contrastar.
  - No convierte divisas (dólares y euros separados).
  - El JSON del banco guarda `costInput`, de modo que `pnpm --filter @radioguia/latency cost:report -- --from-report <json>` lo rehace.
  - `--session` necesitaría el resumen de la sesión desde la API de A: todavía no.
- **Primera ejecución (motores mock, 45 s)**: el contador del worker (0,029 $) coincide con el cálculo del banco (0,029 $); la extrapolación da 2,47 $ por tour (proporción voz/hablado 0,83) frente a los 2,82 $ del briefing. **Las cifras para el pitch tienen que salir de la ejecución real con Soniox** (issues #21 y #27).
- **Pendiente (B11)**: el freno global `AI_DAILY_BUDGET_USD` (§8.9), que hace arrancar en `captionsOnly` las sesiones nuevas cuando el coste del día del worker lo supera.

### [2026-11-29] B · Control, flags, RPC y ring buffers (B10)
- **RPC** (`apps/translator/src/livekit/rpc.ts`), con el mismo formato que usa el cliente de A (`packages/realtime-client/src/livekit/backfill.ts`):
  - `rg.captions.backfill`: `{ lang, sinceSeq }` → `{ captions }`. Son los finales de ese idioma con `seq > sinceSeq`, en orden y como mucho 50, validados con `BackfillResponseSchema`. Incluyen el `audio` con el que se publicaron. Una petición mal formada devuelve `RpcError` 1500 (los códigos < 1500 los reserva rtc-node).
  - `rg.ping`: `{ workerNowMs }`. Con esto el banco de B08 deja de usar el desfase 0 (`same-host`) y sincroniza de verdad.
- **Ring buffers** (`packages/pipeline/src/ring-buffer.ts`, `SeqRing`): uno por idioma (`es` + destinos), con los 50 últimos finales tal como se publicaron. Siempre ordenado por `seq`, y un `seq` repetido sustituye al anterior.
- **Control** (`src/session/control.ts`):
  - `pause` pasa por la sesión (estado `paused`) y la E/S: deja de enviar audio a Soniox (`pause()` de cada flujo, con *keepalive*), hace `flush` de lo pendiente (sus subtítulos salen) y **vacía el TTS**: cancela el carril y `AudioSource.clearQueue()`. Medido en integración: `tr-en` se calla en menos de 500 ms.
  - `resume` vuelve a `live`; `flush` aplica la regla 6.
- **Flags**: contador por idioma (`WorkerSummary.langs[x].flags`) y total (`status.flagsTotal`). Se ignoran los de idiomas que no están en la sesión y los de un mismo oyente con menos de 5 s de separación (§6.4 lo pide al cliente; el worker no se fía).
- **Mensajes de datos sin remitente conocido**: rtc-node busca al remitente por identidad entre los participantes que el worker ya conoce. Un mensaje que llega en el mismo instante en que alguien entra en la sala llega sin participante y **se descarta**: sin remitente no se puede comprobar que un `pause` venga del guía. No afecta al uso real, porque el guía lleva tiempo conectado cuando pulsa. Las pruebas esperan a que se propague la entrada antes de enviar.

### [2026-11-29] B · Errores, resiliencia y límites (B11)
- **Errores de Soniox STT** (`src/engines/soniox/errors.ts`, tabla de §8.7):
  - 408/413 → reabrir;
  - 429 → ese idioma `degraded`;
  - 402 → toda la sesión `degraded`;
  - 401/403/400 → `degraded` sin reintentos;
  - 5xx y caídas → reintento a los 0,5, 1, 2 y 4 s; después `degraded` con sondeo cada 30 s.
  - Los fallos solo se olvidan si el flujo reabierto aguanta 30 s: uno que se cae nada más abrirse no reintenta cada 0,5 s para siempre.
- **Supervisor de flujo** (`src/session/rotation.ts`, `SttSupervisor`), uno por flujo (`es` + destinos):
  - antes de cambiar de flujo por un error, el segmentador corta lo pendiente, porque el reloj del flujo nuevo empieza de cero;
  - mientras un flujo está caído se pierde lo que se diga en ese rato (≈ 0,5 s en un 503);
  - si cae `es`, solo se pierden los subtítulos en español y el resto sigue.
  - **Rotación preventiva** a los 235 min: se abre otro flujo en paralelo con el mismo audio y, en el siguiente corte de segmento, se cambia a él. De lo que el nuevo había dicho se descartan las respuestas cuyos originales acaban antes del fin del segmento cortado (y su traducción). Prueba con reloj falso: 12 frases, 2 rotaciones, ni huecos ni duplicados. Límite conocido: si la traducción de lo posterior al corte llega sola, sin originales, se pierde (unas palabras, una vez cada 235 min).
- **`status`**: un destino sin STT pasa a `mode: 'degraded'` (sin voz; los oyentes vuelven a la voz original). `alert` por prioridad: `engine_error` (STT `es` o destino degradado, saldo agotado o TTS degradado) > `guide_lost` > `lag_high`.
- **`guide_lost`** (`src/session/timeouts.ts`): el guía, que ya había estado, sin micro publicado durante > 3 s (`LAG.guideAlertAfterMs`). Ni antes de su primera entrada (en la demo la sesión se crea antes) ni en pausa.
- **`guide_timeout`**: 10 min sin guía **y** sin oyentes → fin de la sesión con `endedReason: 'guide_timeout'`. Es un motivo interno; la API HTTP de `stop` sigue aceptando solo `guide_ended | admin | timeout`.
- **240 min**: el corte ya estaba (`limits.maxDurationMin`, `timeout`). A los 230 min el worker deja un aviso en el log. `StatusEvent` no tiene un campo para ese aviso; **la consola del guía puede mostrarlo con `elapsedSec`** (C).
- **`AI_DAILY_BUDGET_USD`** (`src/session/budget.ts`): suma lo gastado hoy (día UTC; directo + precalentado) por las sesiones de este worker. Si llega al límite, las sesiones **nuevas** arrancan en `captionsOnly`, con un error en el log y `rg_engine_errors_total{engine="budget"}`. Las que ya están en directo siguen. Un límite de 0 significa sin freno.
- **Reinicio del proceso**: un nuevo `start` crea otra sesión que entra en la misma sala (LiveKit sustituye al participante `translator` anterior). Probado matando el worker con SIGKILL.
- **`seq` que sigue creciendo tras un reinicio**: el almacén de subtítulos del cliente (`packages/realtime-client/src/livekit/captions-store.ts`, de A) descarta los finales con un `seq` ya visto y los parciales con `seq` ≤ al último final. Si el worker nuevo empezara en 0, los oyentes que siguen conectados no verían nada hasta superar el `seq` anterior. Por eso el primer `seq` de cada idioma son las décimas de segundo desde el 1/1/2026 (`seqBase`, ≈ 287 millones hoy; cabe en 32 bits hasta 2032). Así crece siempre, también entre reinicios, y sigue siendo un entero no negativo como pide el contrato. Se arregla en el worker, sin cambiar contratos ni código de A.
- **Pruebas**: `MockSttEngine({ faults })` inyecta un error en un flujo a una altura del audio dada; `createWorker({ createEngines })` permite usar esos motores.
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
- **Sonda `window.__rgE2E`** (actualización): las pantallas definitivas de C ocultan el estado (`hidden data-e2e-probe`) y ya no pintan `hook-state`. Con `?rt=` en la URL, `hooks.ts` expone `window.__rgE2E.{listener,guide,projector} = { state(), actions }` y los e2e leen ahí el estado; pulsan los botones reales de C (`start-listening`, `go-live`, `guide-end`, atajo `R` del proyector). Sin `?rt=` no se expone nada.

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

### [2026-11-29] A · Seguridad (A18)
- **CSP** en `next.config.ts` (`headers()` → `src/server/csp.ts`) para todas las rutas: `default-src 'self'`; `connect-src` con `wss://*.livekit.cloud`, `https://*.livekit.cloud` y la URL de `NEXT_PUBLIC_LIVEKIT_URL` (o `LIVEKIT_URL`) en ws/http; `media-src` con `blob:` y `mediastream:` (audio de LiveKit y del replay); `frame-ancestors 'none'`, `object-src 'none'`. El dominio del worker no hace falta (el navegador no lo llama).
- **`script-src 'unsafe-inline'`**: Next inyecta scripts en línea y las páginas son estáticas/PPR (`cacheComponents`); un CSP con *nonce* obligaría a renderizarlas todas en dinámico. `'unsafe-eval'` y `ws:` solo en desarrollo (HMR).
- `Permissions-Policy: microphone=(self), screen-wake-lock=(self), camera=(), geolocation=()`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- Revisado: ninguna respuesta pública incluye `projector_key_hash` ni datos de otros guías (`JoinInfo` se construye campo a campo; `projector-token`/`projector-info` exigen la clave; las de guía comprueban dueño). Comprobado en local con la build: todas las páginas sin errores de consola.

### [2026-11-29] A · Extras (A19, parcial)
- `POST /api/v1/tours/:tourId/glossary/import` con cuerpo CSV (`term,kind,en,fr,de,it,pt`; columnas de idioma opcionales y en cualquier orden; `,` o `;`; comillas RFC 4180; BOM tolerado). Reemplaza el glosario con las reglas de `PUT glossary`.
- `GET /api/v1/sessions/:sessionId/transcript.txt[?lang=]` (dueño): texto plano por idioma con `[mm:ss]` desde el primer segmento; solo hay datos si el tour tenía `saveTranscript`.
- `POST /voices/preview` queda pendiente hasta que B marque `worker.voices`.

### [2026-11-29] A · LiveKit autoalojado de respaldo (A20, extra)
- Configuración en `infra/livekit/` (no en `infra/fly/`, para que el workflow del worker no la dispare): `livekit.yaml`, `livekit.fly.toml` y los pasos en su README. No se activa: necesita IP v4 dedicada en Fly (coste) y decisión humana.

### [2026-11-29] A · Métricas de la prueba de carga (A15, corrección)
- La primera ejecución (40 bots, CI) dio **1,18 huecos/min/bot** y **3 bots perdidos** por artefactos de medida: el detector contaba como hueco cada pausa de 200 ms–1,5 s entre segmentos de audio del mock-translator (~9,7 finales/min), y los bots `es` (suscritos a `guide-mic`, que no existe sin guía real) nunca podían "recuperar" audio tras el caos.
- **Hueco** = silencio > 200 ms dentro de un segmento anunciado por el worker (`caption.audio.plannedStartMs` + `durationMs`, encadenados como en el worker, con 250 ms de margen en los bordes). El silencio de un corte provocado se mide como recuperación, no como hueco (`reset()` al reconectar).
- **Recuperación** de un bot cuya pista nunca ha sonado = volver a entrar. Una recuperación pendiente al acabar la prueba solo cuenta como bot perdido si lleva > 10 s.


### [2026-11-29] B · Imagen Docker del worker (B12)
- **`apps/translator/Dockerfile`**: multietapa sobre `node:24-bookworm-slim`, con contexto de build en la **raíz del repo** (como lo despliega A16).
  - Etapa 1: `pnpm install --filter "@radioguia/translator..."` y `pnpm deploy --prod --legacy /out`. Comprueba que hay `src/main.ts` y rtc-node.
  - Etapa 2: solo `/out`, con usuario `node`, `HEALTHCHECK` con `fetch` a `/healthz` (sin instalar `curl`) y `CMD node --import tsx src/main.ts` (Node es el PID 1 y recibe `SIGTERM` sin shell en medio).
- **`tsx` pasa a dependencia de ejecución** del worker: los paquetes del workspace (`@radioguia/contracts`, `@radioguia/pipeline`) se exportan en TypeScript sin compilar. La alternativa, un *bundle* con esbuild, obligaría a dejar fuera los binarios nativos de rtc-node y a mantener otra configuración; con tsx la imagen ejecuta el mismo código que las pruebas.
- **`--legacy` en `pnpm deploy`**: pnpm 10+ exige `inject-workspace-packages=true` (en `pnpm-workspace.yaml`, que es de A). Se le comenta a A en el issue #72.
- **`Dockerfile.dockerignore`** junto al Dockerfile (lo aplica BuildKit) en vez de `apps/translator/.dockerignore`: con el contexto en la raíz, un `.dockerignore` en la carpeta del worker no se usaría, y el de la raíz es de A.
- **Medido en local**:
  - imagen de 411 MB; sana a los 6 s;
  - `SIGTERM` en 5,8 s con una sesión en directo y en 0,3 s sin sesiones (`kill_timeout = 15`);
  - en producción sin `WORKER_SHARED_SECRET`, sale con el mensaje de configuración;
  - con una sesión real contra el LiveKit de Docker llegan subtítulos y voz por `tr-en`, así que el binario de rtc-node para Linux funciona.
  - Para esa prueba el contenedor comparte la red del de LiveKit, porque `--node-ip 127.0.0.1` anuncia ICE en 127.0.0.1. En Fly.io se conecta a LiveKit Cloud.
- **`dev-start`**: `--server-url` (la URL de LiveKit tal como la ve el worker) y `--print` (solo imprime el `StartSessionRequest`) para probar el worker dentro de Docker.
- **CI**: la construcción de la imagen en cada PR es de A (`ci.yml`): issue `needs-A` #72, con el job propuesto.

### [2026-11-29] B · Grabación de la demo para el plan B2 (B13, herramienta)
- **`tools/demo-replay record`** (`src/record.ts`):
  - entra en la sala como participante **oculto** (`hidden`, `role=projector`; no cuenta como oyente);
  - guarda los `caption`/`status` con su hora de llegada y graba las pistas `es` (= `guide-mic`) y `tr-{lang}` a 48 kHz;
  - termina al cumplirse `--seconds` o cuando un `status` dice `ended`.
- **Export** (`src/export.ts`):
  - `Timeline` con `source: "recorded"`, validado con `TimelineSchema`;
  - tiempos **relativos al inicio de la grabación** (como la versión escrita a mano: quien reproduce suma su hora), en `atMs`, `emittedAtMs`, `srcStartMs`, `srcEndMs`, `audio.plannedStartMs` y `status.atMs`;
  - `sessionId` reescrito a `democatedral`; `seq` y textos intactos;
  - solo `caption` y `status` (no los `control`).
- **Audio**: cada trama se coloca por su hora de llegada (huecos en silencio; una ráfaga va detrás de la anterior y se reajusta si deriva más de 200 ms). Se guarda a **24 kHz** (`--rate`), promediando pares de 48 kHz: ≈ 2,9 MB por minuto y pista en vez de 5,8, lo que importa para git y para servir los ficheros desde la web.
- **Destino**: por defecto `tools/demo-replay/tmp/` (ignorado por git). Para sustituir los recursos del plan B2: `--out fixtures/demo-replay --captions fixtures/captions/demo-catedral.json`, **solo con una sesión real y revisión humana** (BLOCKERS B13, issue #84).
- **Probado con motores mock**: 70 s, 490 eventos (58 finales) y 4 pistas. La voz de `en.wav` empieza a 114 ms de su `plannedStartMs` (el retraso de red). En `es`, `srcStartMs` no cuadra con el audio porque el MockStt saca los tiempos de su guion; con Soniox salen del audio de verdad.
- **No se publican** `fixtures.captions.real` ni `replay.assets` hasta la grabación real. Al sustituir `demo-catedral.json`, A tiene que regenerar `packages/realtime-client/src/mock/demo-timeline.ts`: su prueba de sincronía falla si no coinciden.

### [2026-11-30] B · Ajuste del retraso por variables de entorno (preparación de B15)
- `STT_MAX_ENDPOINT_DELAY_MS` (500–3000), `SEGMENTER_CLAUSE_MIN_CHARS`, `SEGMENTER_MAX_CHARS` y `SEGMENTER_SILENCE_MS` en el worker; sin ellas, los valores de §8.4 (1000 ms, 40, 120, 700 ms). Así cada intento del plan de ajuste de §8.5 (issue #55) es cambiar una variable y repetir `pnpm latency`, sin PR de código por intento.
- El worker publica el ajuste efectivo en `/healthz` (`tuning`) y el banco de retraso lo copia en la sección "Configuración" del informe (antes estaba escrito a fuego y habría mentido tras un ajuste).

### [2026-11-30] B · Voz del TTS: Bryce (B14)
- Muestras de Adrian, Daniel, Emma, Grace, Nina y Bryce (`tts-rt-v2`, texto de §10.5 en en/fr/de; `fixtures/audio/voices/index.md`). El usuario delegó la elección. **Bryce**: es la más rápida con el mismo texto (19,5–22,7 s frente a 22,4–25,8 s), y el primer pase real del banco da voz traducida 13–17 % más larga que el original, que es lo que hace crecer la cola (issue #55).
- `DEFAULT_TTS_VOICE=Bryce` en Fly (puesto por el humano) y en `apps/translator/.env.example`; respaldo en código `FALLBACK_TTS_VOICE = 'Bryce'`.

## 2026-11-30 · A16 · El precalentado del worker se pide tras `/start`, no al crear la sesión

BRIEFING §6.3/§13 decía que la web llama a `POST /v1/sessions/:id/prewarm` al crear una sesión de demo, pero el worker
solo crea la sesión al recibir `/start` (necesita el `StartSessionRequest` con el token de LiveKit), así que respondía
404 y el precalentado no servía. Ahora `startSession` lo llama, en segundo plano, justo después de que el worker acepte
el arranque. Las conexiones a Soniox se siguen abriendo antes de que el guía hable.

### [2026-11-30] B · Ajuste del retraso con Soniox real (B15, primera ronda)
- Banco local (`pnpm latency -- --local --engine real`), monólogo **sintético** de 161 s (`make:monologue`, voz Adrian), 3 idiomas, 10 oyentes; informes en `docs/reports/latency/20261130-*`. Pasos de §8.5 en orden, por variables de entorno (sin cambiar código):

  | configuración | en p95 | fr p95 | de p95 |
  | --- | --- | --- | --- |
  | base (§8.4, voz Adrian) | 4,1 s | 4,6 s | 4,4 s |
  | `STT_MAX_ENDPOINT_DELAY_MS=600`, `SEGMENTER_CLAUSE_MIN_CHARS=25`, `SEGMENTER_SILENCE_MS=500`, voz Bryce | 3,2 s | 2,7 s | 3,2 s |
  | lo anterior + `SEGMENTER_MAX_CHARS=80` | 3,7 s | 2,8 s | 3,5 s |
  | 500 ms / 20 car. / 400 ms / 70 car. | 2,7 s | 3,5 s | 4,5 s |

- **Elegida para producción:** 600 ms / 25 car. / 500 ms (máx. 120). Más agresivo empeora: frases más cortas dan más segmentos y más arranques de TTS. Entre ejecuciones con la misma configuración hay ±0,5 s de variación: hacen falta repeticiones y el monólogo humano para el veredicto.
- **Aún no cumple p95 < 3 s** en en/de (≈ 3,2 s). Siguiente paso de §8.5: TTS de respaldo (Cartesia, B17, necesita cuenta) y, para la demo, el guion con frases cortas o con comas (issue #55). Las ejecuciones cortadas a medias (cambios de rama durante la medición) se han descartado.

### [2026-12-02] B · Revisión técnica del retraso y del ruido (B23)
- **Reloj tras silenciar el micro:** el `end_ms` de Soniox cuenta audio enviado, no tiempo. Tras un silencio de N s todos los segmentos parecían llegar N s tarde: con más de 7 s, N4 (resincronización) en cada segmento. `SttSupervisor` lleva el reloj por tramos (`startWallAt`).
- **Cortes:** ordinales alemanes ("im 9. | Jahrhundert"), abreviaturas ("St. | James"), iniciales y miles partidos ("1, | 100 years") ya no cortan.
- **Cola:** se cuenta lo que falta por sintetizar del segmento que suena.
- **Banco:** nueva columna "desde el INICIO" del segmento. El retraso de §8.5 se mide desde el FIN y no incluye lo que el turista espera mientras el guía dice la frase.
- **Método:** respuestas reales de Soniox (161 s, voz sintética, es→en/fr/de) grabadas una vez y pasadas por `main` y por este código, con un TTS modelado. En habla continua la mejora es pequeña (p50 −0 a −0,2 s; fr p95 −0,4 s; de 89 → 84 trozos). Los valores absolutos del modelo no son comparables con el banco. Falta medir con LiveKit y voz humana.
- **Dónde está el tiempo:** Soniox entrega la traducción a trozos, uno cada ≈ 1,8 s (mediana), sin texto provisional; el corte queda listo ≈ 1,2 s después del fin del original. Es el suelo con este motor.
- **Descartado:** otra política de velocidad (simulada: < 1 % de p95) y huecos en la pista de voz.
- **Ruido:** WER en español con ruido sintético (voces + tráfico): limpio 2,2 %; 10 dB 2,2 %; 5 dB 2,2 %; 0 dB 5,0 %. Con un filtro clásico (Wiener + paso alto): 2,4 / 4,3 / 6,9 %. No se añade supresor en el worker. Una sola voz sintética y una ejecución por condición; no se han probado RNNoise ni DeepFilterNet.

### [2026-12-02] B · Robustez y fin de turno (B24)
- **Fin de turno de Soniox:** `max_endpoint_delay_ms` 1500, `endpoint_latency_adjustment_level` 2, `endpoint_sensitivity` 0,3 (los recomienda Soniox para menos retraso), ajustables con `STT_ENDPOINT_LATENCY_LEVEL` y `STT_ENDPOINT_SENSITIVITY`. Con 600 ms (B15) oía "más de 8. Metros" por "ochenta metros" en 4 de 4 repeticiones y salían 16 frases de menos de 15 letras en inglés; con 800 ms o más, ninguna. Sustituye a la elección de B15, cuyas mediciones estaban incompletas.
- **Medido** (Soniox real, LiveKit local, monólogo sintético, 10 oyentes, 2 pases completos por lado; p95 en/fr/de): 600 ms 4,2 / 4,1 / 4,5 s → nuevo 3,7 / 3,4 / 4,1 s. Objetivo < 3 s no cumplido.
- **Descartado con datos:** niveles 1 y 3, 500 ms, y `finalize` en cada micropausa (adelanta el texto 0,8 s pero el WER pasa de 1,5 a 5 %).
- **Sala perdida:** el worker no atendía `Disconnected`; quedaba "live" fuera de la sala y `start` (idempotente) no lo recuperaba. Ahora vuelve solo (hasta 6 intentos), conserva la pausa, se aparta si otro worker ha entrado y cierra si la sala ya no existe. El resumen de una sesión recuperada no incluye el coste de antes del corte.
- **Subtítulos:** la regla de silencio ya no corta a mitad de palabra.
- **Pendiente:** Soniox admite 10 flujos simultáneos por defecto; una sesión de 3 idiomas usa 4 de STT, más los de voz.

### [2026-12-03] B · Voz traducida sin cortes (B25)
- **Síntoma:** en la primera prueba con móviles (3/12) la voz se oía entrecortada. En Fly, el bucle de eventos del worker llegó a pararse 1,2 s (p99 80 ms) y la pista solo guardaba 100 ms de audio por delante: cada parada más larga la dejaba en silencio.
- **Arreglo:** `SOURCE_QUEUE_MS` de 100 a 1000 ms (solo se adelanta audio ya sintetizado: no añade retraso, y `clear()` lo vacía igual) y RED en las pistas `tr-{lang}`, como ya lleva `guide-mic`.
- **Prueba:** `test/integration/stall.test.ts` (las de integración corren ya en serie: este test para la CPU y falseaba las demás) para el worker 400 ms ocho veces mientras suena y mide los huecos con un oyente en otro proceso. Con 100 ms: cinco huecos de ~300 ms; 300 ms: uno; 500 y 1000 ms: ninguno. La pausa del guía calla la voz en 64–76 ms con 500–1000 ms (305 ms con 100).
- **Pendiente:** saber por qué se para el bucle de eventos en Fly. Descartado: la síntesis de Soniox, que genera unas 1,3 veces el tiempo real sin huecos, también con cinco idiomas a la vez.

### [2026-12-03] B · Revisión de código: congelación, suplantación del guía y condensación (B26)
- **Worker congelado:** `LangPublisher.pump` se relanzaba mientras quedara un resto de < 10 ms en la cola. Con la fuente vacía, `waitForPlayout` vuelve al instante y el bucle de microtareas congelaba el worker entero (prueba: un temporizador de 300 ms no llegaba a dispararse). Ahora solo se relanza con tramas completas; el resto sale con el siguiente audio o al cerrar el segmento.
- **Suplantación del guía:** `isGuide`/`isListener` aceptaban el atributo `role`, que un oyente puede cambiarse (`canUpdateOwnMetadata`), y así pausar la traducción de todos. Ahora solo cuenta la identidad firmada por la web (`guide_`, `listener_`).
- **Condensación:** las muletillas solo se quitan con coma detrás ("So far…" quedaba "far…"), salvo vacilaciones ("euh", "äh", "ehm"). Las repeticiones no se tocan en fr/de ("vous vous trouvez", "die die Kirche baute").
- **Límite de voz de Soniox:** con 4 idiomas y 2 síntesis en vuelo por idioma, Soniox respondió `limit_exceeded` y el francés se quedó sin voz (3/12). Ahora hay un tope de síntesis simultáneas para todo el proceso (`SONIOX_TTS_MAX_CONCURRENT`, 4 por defecto): la que no cabe espera su turno.
- **Pendiente (de A):** los clientes aceptan `status`/`caption` de cualquiera; un oyente puede dar la visita por terminada en todas las pantallas (issue).
