# Plan A · REALTIME — tiempo real, backend e infraestructura

> **Agente:** A. **Rama:** `feat/A-NN-nombre`. **Worktree:** `../radioguia-A`.
> **Arranca:** cuando exista la etiqueta `common-done`. **Termina su trabajo en paralelo:** martes 1/12 a las 23:59; después, `INTEGRATION.md` (A actúa como integrador).
> **Lee antes:** `CLAUDE.md`, `docs/BRIEFING.md` (sobre todo §2.4, §3, §6, §7, §11, §12.5, §13) y `docs/plans/00-COMMON.md` §0 y K02–K03.

---

## 1. Objetivo y propiedad

**Objetivo:** que todo lo que no es IA ni interfaz funcione de verdad: base de datos, autenticación, API REST, salas y tokens de LiveKit, la capa cliente de tiempo real que usan las pantallas (conexión, suscripción por idioma, reconexión, *backfill*, sincronía de reloj, *wake lock*), el despliegue con HTTPS accesible desde móviles reales y la prueba de carga con ≥ 30 oyentes.

**Carpetas de las que A es dueño** (lista exacta en `docs/plans/ownership.json`):

- `packages/db/`, `packages/realtime-client/` (excepto `src/api.ts`, que es contrato), `packages/config/`
- `apps/web/src/app/api/`, `apps/web/src/server/`, `apps/web/src/lib/`, `apps/web/proxy.ts`, `apps/web/next.config.ts`, `apps/web/playwright.config.ts`
- `apps/web/e2e/harness/`, `apps/web/e2e/specs/realtime/`, `apps/web/e2e/specs/integration/`
- `infra/`, `tools/loadtest/`, `tools/fake-guide/`, `scripts/`, `.github/`, `turbo.json`, `biome.json`, `pnpm-workspace.yaml`, `package.json` raíz
- `docs/reports/loadtest/`, `docs/plans/status/A.json`

**Compartidas (con cuidado):** `pnpm-lock.yaml`, `apps/web/package.json`, `docs/plans/BLOCKERS.md` (solo tu sección), `docs/DECISIONS.md` (solo añadir).

**NO puede tocar:** `apps/translator/`, `packages/pipeline/`, `tools/latency|mock-translator|demo-replay/`, `fixtures/` (de B); ninguna ruta de pantallas, `components/`, `features/`, `styles/`, `packages/i18n/`, `docs/design/` (de C); `packages/contracts/` y `packages/realtime-client/src/api.ts` salvo con un PR `contract/*` (§4.3).

---

## 2. Dependencias y mocks

| Necesita | De | Mientras no esté, usa |
| --- | --- | --- |
| Contratos, mocks, CI, Docker local | Fase común (`common-done`) | — (no arranca sin ello) |
| Worker real con la API de §6.3 del briefing | B (`worker.api`, `worker.docker`) | `tools/mock-translator` (misma API; en local y desplegado en Fly.io) |
| Pantallas reales | C | Los `placeholder` de la fase común y tests contra los *hooks* |
| Claves de LiveKit Cloud, Neon, Vercel, Fly | Humanos | LiveKit y Postgres en Docker local; apuntar en BLOCKERS y seguir |
| Grabación real de la voz del guía | Humanos (vía B en `fixtures/audio/`) | `fixtures/audio/synthetic-voice-60s.wav` |

**Lo que A entrega a los demás** (y la clave de `status/A.json` que lo anuncia): ver §5.

---

## 3. Tareas

Leyenda: **[DEMO]** imprescindible para el 4 de diciembre · **[EXTRA]** solo si sobra tiempo (se puede cortar sin romper nada). La hora es objetivo, no límite.

### A01 · Base de datos: esquema, migraciones y *seed* [DEMO] · dom 29, 01:30

- **Qué:** `packages/db` con Drizzle sobre Postgres (driver `postgres` / `drizzle-orm/postgres-js`, sirve igual para Neon con la URL *pooled* y para Postgres local).
- **Archivos:** `packages/db/src/schema.ts` (tablas de §7 del briefing, con las tablas de Better Auth generadas con `npx auth@latest generate --output packages/db/src/auth-schema.ts`), `src/client.ts` (`createDb(url)`), `src/seed.ts`, `drizzle.config.ts`, `migrations/*`, `test/schema.test.ts`.
- **Pasos:**
  1. Definir tablas, índices (incluido el UNIQUE parcial de `join_code` con `WHERE state IN (...)`) y `term_norm` (función `normalizeTerm`: minúsculas + `normalize('NFD')` sin diacríticos + espacios colapsados).
  2. `pnpm db:generate` → revisar el SQL → `pnpm db:migrate` contra Postgres de Docker.
  3. *Seed*: usuario `demo@radioguia.test` con contraseña de `SEED_DEMO_PASSWORD` (si falta, el *seed* aborta con mensaje), perfil plan `demo`, tour "Visita a la Catedral de Oviedo" (`en`, `fr`, `de`) con el glosario de `fixtures/glossary/oviedo.json` (leer, no editar; si aún no existe, usar la tabla de §8.3 del briefing escrita en `src/seed-glossary.ts` y anotar en DECISIONS que se unifica cuando B cree el fichero).
- **Comandos:** `pnpm infra:up && pnpm db:migrate && SEED_DEMO_PASSWORD=local-only pnpm db:seed`
- **Pruebas:** migración desde cero en una BD vacía (CI); inserción duplicada de `glossary_term` con distinta tilde falla; dos sesiones activas con el mismo `join_code` fallan y una terminada no.
- **Aceptación:** tests en verde en CI con el *service* de Postgres; `pnpm db:seed` es idempotente (dos veces seguidas, sin duplicados).

### A02 · Autenticación del guía [DEMO] · dom 29, 03:00

- **Archivos:** `apps/web/src/server/auth.ts` (Better Auth, email+contraseña, adaptador Drizzle, plugin `nextCookies`), `apps/web/src/app/api/auth/[...all]/route.ts`, `apps/web/proxy.ts` (protege `/app/**`; redirige a `/entrar?next=`), `apps/web/src/server/session.ts` (`requireGuide(request)` → `{ userId }` o `ApiError('UNAUTHORIZED')`), `apps/web/src/app/api/v1/me/route.ts` (GET/PATCH, crea `guide_profile` al primer acceso).
- **Pasos:** configurar `BETTER_AUTH_SECRET`/`BETTER_AUTH_URL`; `REQUIRE_EMAIL_VERIFICATION=false`; respuesta de `/me` validada con `MeSchema` (incluye `usage` del mes desde `usage_month`).
- **Pruebas:** registro → login → `/me` 200; sin cookie → 401 con `ApiErrorSchema`; `PATCH /me` con `tipUrl` inválida → 400 `VALIDATION`.
- **Aceptación:** tests de *route handlers* en verde; e2e `specs/realtime/auth.spec.ts`: registrarse y llegar a `/app`.

### A03 · API de tours y glosario [DEMO] · dom 29, 05:00

- **Archivos:** `apps/web/src/app/api/v1/tours/route.ts`, `tours/[tourId]/route.ts`, `tours/[tourId]/glossary/route.ts`, `tours/clone-demo/route.ts` (según §6.2 la ruta es `POST /tours/:tourId/clone-demo`; implementar `POST /tours/clone-demo` **y** aceptar la forma con `:tourId` ignorándolo, y anotar en DECISIONS), `apps/web/src/server/quotas.ts`, `apps/web/src/server/http.ts` (helpers: `json(data, schema)`, `handleError`, `parseBody(schema)`).
- **Pasos:** cada handler valida la entrada con el esquema de entrada y la salida con el de salida (en desarrollo lanza si no cumple); dueño comprobado (`403 FORBIDDEN`); `PUT glossary` reemplaza en transacción, rechaza > 200 términos y duplicados normalizados; cuotas por plan (§7 del briefing) en `createTour` (idiomas máximos).
- **Pruebas:** CRUD completo; 403 con otro usuario; 402 `QUOTA_EXCEEDED` con 4 idiomas en plan `guia`; glosario con "Cámara Santa" y "camara santa" → 400.
- **Aceptación:** todos los tests en verde; respuestas validan con los esquemas.

### A04 · Servicio LiveKit: tokens por rol, salas y códigos [DEMO] · dom 29, 06:30

- **Archivos:** `apps/web/src/server/livekit.ts`, `apps/web/src/server/join-code.ts`, `test/livekit.test.ts`, `test/join-code.test.ts`.
- **Pasos:**
  1. `mintToken(role, { sessionId, userId|anonId|nonce, lang? })` con `AccessToken` de `livekit-server-sdk`: identidades, TTL, *grants* y atributos **exactamente** como la tabla de §6.2 del briefing (`canPublishSources: ['microphone']` para el guía; `hidden: true` para el proyector; `canUpdateOwnMetadata` para el oyente).
  2. `ensureRoom(sessionId)` con `RoomServiceClient.createRoom({ name: roomName(id), maxParticipants: 150, emptyTimeout: 600 })`; idempotente.
  3. `generateJoinCode()` con `JOIN_CODE_ALPHABET` y reintento si choca con una sesión activa; `normalizeJoinCode(input)` (`trim().toUpperCase()`).
- **Pruebas:** decodificar el JWT y comprobar *grants* por rol; 1 000 códigos sin caracteres ambiguos; `ensureRoom` dos veces contra LiveKit local no falla.
- **Aceptación:** tests en verde (los de sala, contra LiveKit de Docker en CI).

### A05 · Sesiones: crear, abrir, terminar y cliente del worker [DEMO] · dom 29, 09:00

- **Archivos:** `apps/web/src/app/api/v1/tours/[tourId]/sessions/route.ts`, `api/v1/sessions/[sessionId]/start/route.ts`, `.../end/route.ts`, `.../token/guide/route.ts`, `.../summary/route.ts`, `apps/web/src/server/worker-client.ts`, `apps/web/src/server/sessions.ts`, `apps/web/src/server/qr.ts`, `api/v1/sessions/[sessionId]/qr.svg/route.ts`.
- **Pasos:**
  1. `POST /tours/:id/sessions`: crea `broadcast_session` (`scheduled`), `join_code` (o `customJoinCode` si plan `demo`), `projector_key` aleatoria de 32 bytes (se devuelve **una vez** en `projectorUrl`; se guarda su SHA-256), `joinUrl = APP_URL/l/CODE`, `qrSvgUrl`. Si `isDemo`, llama a `worker.prewarm` en segundo plano.
  2. `POST /sessions/:id/start`: valida estado (`scheduled|starting|live|paused` → idempotente; `ended|failed` → 409), `ensureRoom`, `mintToken('translator')`, construye `StartSessionRequest` desde la BD (idiomas, glosario, contexto, voces, `limits.lazyTts = !isDemo`, `captionsOnly` si cuota agotada, `callback`), llama al worker con reintentos (3 × 1 s; si falla → 503 `WORKER_UNAVAILABLE` y estado `failed` solo tras 3 intentos), estado `live`, devuelve `SessionStarted` con token del guía.
  3. `POST /sessions/:id/end`: estado `ending`, `worker.stop`, responde `{ state: 'ending' }`. El paso a `ended` lo hace el callback de resumen (A13) o, como respaldo, un temporizador de 30 s.
  4. `worker-client.ts`: `start`, `stop`, `prewarm`, `stats`, `health` con `fetch`, Bearer `WORKER_SHARED_SECRET`, *timeout* 5 s, validación de respuestas.
  5. QR en SVG con `qrcode` (margen 2, corrección `M`, colores de los tokens pasados como parámetro `?theme=dark|light`).
- **Pruebas:** con `mock-translator` en marcha (CI ya lo arranca): crear → start → el mock recibe un `StartSessionRequest` válido y se une a la sala; `start` dos veces → una sola sesión en el worker; worker apagado → 503; `end` → `ending`.
- **Aceptación:** tests en verde; **sync** `api.sessions`.

### A06 · API pública: unirse, tokens de oyente y proyector, *feedback* [DEMO] · dom 29, 10:30

- **Archivos:** `api/v1/join/[code]/route.ts`, `api/v1/join/[code]/token/route.ts`, `api/v1/sessions/[sessionId]/projector-token/route.ts`, `api/v1/sessions/[sessionId]/feedback/route.ts`, `apps/web/src/server/rate-limit.ts`.
- **Pasos:** `GET /join/:code` busca la sesión activa más reciente con ese código (o la última terminada en las últimas 2 h, para mostrar `ended`); `langs = ['es', ...target_langs]`. `POST /join/:code/token`: estado `live|paused` (si no, 409 `SESSION_NOT_LIVE`); cuenta participantes con `RoomServiceClient.listParticipants` y devuelve 409 `SESSION_FULL` a partir de 145; atributo `lang`. *Rate limit* en memoria (ventana deslizante por IP de `x-forwarded-for`): 10/min token, 3/min *feedback*. Proyector: compara SHA-256 de `?k=` en tiempo constante.
- **Pruebas:** código en minúsculas funciona; 11.ª petición por minuto → 429; sesión `scheduled` → 409; clave de proyector errónea → 403.
- **Aceptación:** tests en verde; **sync** `api.join`.

### A07 · Cliente HTTP de la API [DEMO] · dom 29, 11:30

- **Archivos:** `apps/web/src/lib/api-client.ts` (sustituye al mock como opción por defecto), `apps/web/src/lib/http-api-client.ts`, `apps/web/src/lib/mock-api-client.ts` (se conserva), `test/http-api-client.test.ts`.
- **Pasos:** `HttpApiClient implements ApiClient` (C03 de la fase común): `fetch` relativo con `credentials: 'include'`, validación de respuestas con Zod, `ApiError` tipado desde `ApiErrorSchema`; auth con el cliente de Better Auth (`createAuthClient`). `getApiClient()` devuelve el mock solo si `NEXT_PUBLIC_MOCK_API=1`.
- **Pruebas:** contra el servidor de Next arrancado en el test (o handlers importados): cada método de la interfaz, éxito y error.
- **Aceptación:** con `NEXT_PUBLIC_MOCK_API=0`, la pantalla *placeholder* `/app` lista los tours del *seed*; **sync** `client.http`.

### A08 · Despliegue accesible desde móviles reales con HTTPS [DEMO] · dom 29, 13:00

- **Objetivo:** una URL `https://` que un humano abre en un iPhone y un Android con datos móviles, con salas en LiveKit Cloud y un worker en Fly.io (al principio `mock-translator`; en A16 el real).
- **Archivos:** `infra/fly/translator.fly.toml` (app `FLY_APP_TRANSLATOR`, región `cdg`, `internal_port = 8787`, `[http_service] force_https = true`, `min_machines_running = 1`, *health check* `GET /healthz`, VM `shared-cpu-2x` 2 GB), `infra/fly/mock-translator.Dockerfile`, `.github/workflows/deploy-translator.yml`, `.github/workflows/db-migrate.yml`, `infra/scripts/check-staging.sh`, `docs/reports/loadtest/README.md` (formato de informes), `apps/web/vercel.json` (región `fra1`).
- **Pasos (agente):**
  1. Escribir la configuración. `deploy-translator.yml`: en `push` a `main` con cambios en `apps/translator/**`, `tools/mock-translator/**` o `infra/fly/**`, y en `workflow_dispatch` con entrada `image: mock|real`; usa `superfly/flyctl-actions/setup-flyctl` y `flyctl deploy --config infra/fly/translator.fly.toml --dockerfile <según image> --remote-only` con el secreto `FLY_API_TOKEN`.
  2. `db-migrate.yml`: en `push` a `main` con cambios en `packages/db/migrations/**`: `pnpm db:migrate` con el secreto `DATABASE_URL` (antes de que Vercel sirva la versión nueva; si falla, el job falla y avisa).
  3. Vercel: *Production* = `main`; *Preview* por PR con `NEXT_PUBLIC_MOCK_API=1` y `NEXT_PUBLIC_MOCK_REALTIME=1` (las *previews* no tocan la BD real). Documentar en `infra/README.md` la lista de variables por entorno (de `.env.example`).
  4. `check-staging.sh`: `curl -fsS https://$APP/api/v1/health`, `curl -fsS https://$WORKER/healthz`, valida TLS, comprueba que `/l/OVIEDO` responde 200 y que el `JoinInfo` del código de demo es válido.
- **Pasos que hacen los humanos** (el agente los lista en BLOCKERS como "pendiente humano" con instrucciones exactas y sigue): vincular el repo en Vercel y poner variables; `fly auth login` y `fly apps create <FLY_APP_TRANSLATOR>`; `fly secrets set` (WORKER_SHARED_SECRET, INTERNAL_CALLBACK_SECRET, LIVEKIT_*, SONIOX_*); crear `FLY_API_TOKEN` y `DATABASE_URL` como secretos de GitHub Actions; configurar el *webhook* de LiveKit a `https://$APP/api/internal/livekit/webhook`.
- **Pruebas:** `check-staging.sh` en verde; e2e `specs/integration/staging-smoke.spec.ts` (se ejecuta con `pnpm e2e:staging`, no en cada PR): crea sesión con el usuario demo, abre la sala, un oyente WebKit-iPhone recibe subtítulos del mock.
- **Aceptación:** URL de producción con HTTPS respondiendo; un humano abre `https://…/l/OVIEDO` en un móvil real y oye los tonos del mock con subtítulos (lo confirma en `docs/reports/device-checks.md`, que crea el humano). **Sync** `deploy.staging`.

### A09 · `realtime-client`: driver LiveKit del oyente [DEMO] · dom 29, 15:00

- **Archivos:** `packages/realtime-client/src/livekit/listener.ts`, `src/livekit/room.ts` (fábrica de `Room` con opciones comunes), `src/livekit/captions-store.ts`, `src/livekit/audio.ts`, `src/livekit/wake-lock.ts`, `src/livekit/support.ts`, `src/provider.tsx` (selección de driver), `test/listener.test.ts`.
- **Comportamiento** (implementa `useListenerSession` de `api.ts` y la máquina de estados de §2.3 del briefing):
  1. `loading` → `apiClient.joinInfo(code)` → `not_found` | `scheduled` (reintenta cada 5 s) | `ready` | `ended`. `unsupported` si no hay `RTCPeerConnection`.
  2. `start()` (en el gesto): pide token (`anonId` de 16 caracteres en `localStorage`, `lang`), `room.connect(url, token, { autoSubscribe: false })`, `room.startAudio()`, *wake lock* (`navigator.wakeLock.request('screen')` si existe; estado `unsupported|denied|active`).
  3. Suscripción: al publicarse `tr-{lang}` del participante `translator` (o `guide-mic` si `lang === 'es'`), `publication.setSubscribed(true)`; resto en `false`. Adjuntar a un `<audio>` creado y **añadido al DOM antes** de asignar la pista; en Safari llamar a `play()` explícitamente.
  4. `setLang`: `localParticipant.setAttributes({ lang })`, cambia la suscripción sin reconectar (< 300 ms de silencio), recarga el historial con *backfill* del idioma nuevo.
  5. Datos: `RoomEvent.DataReceived` → `decodeMessage` → `captions-store` (parciales reemplazan por `seq`; finales se fijan; historial de 50) y `status`. Estados derivados: `waiting_guide` (`!status.guide.micPublished`), `paused`, `ended`, `captions_only` (`langStatus.mode`), `degraded`.
  6. **Voz original de respaldo:** si `langStatus.mode === 'degraded'`, o si durante 5 s `status.guide.speaking` es verdadero y la pista traducida no ha recibido audio (nivel por `AnalyserNode` o `track.getRTCStatsReport` `audioLevel`), suscribirse a `guide-mic` al 100 % y `usingOriginal = true`; volver al recuperarse (2 s seguidos de audio traducido).
  7. `setOriginalBackground(on)`: suscribe también `guide-mic` al 15 % de volumen.
  8. `flag`: `publishData` a `translator` con `FlagEventSchema`, máx. 1 cada 5 s.
  9. `audio_blocked` si `room.canPlaybackAudio === false` (evento `AudioPlaybackStatusChanged`); `resumeLocal()` llama a `startAudio()`.
- **Pruebas:** unitarias del `captions-store` y de la máquina de estados con un `Room` falso; integración contra LiveKit local + `mock-translator`: se recibe un final en inglés en < 10 s, cambiar a `de` deja de suscribir `tr-en`, modo `degraded` simulado (mock con `?degrade=en`) activa `usingOriginal`.
- **Aceptación:** con `driver="livekit"`, el *placeholder* `/l/OVIEDO` en local muestra subtítulos y suena; tests en verde; **sync** `realtime.listener`.

### A10 · `realtime-client`: driver LiveKit del guía [DEMO] · dom 29, 18:00

- **Archivos:** `packages/realtime-client/src/livekit/guide.ts`, `src/livekit/mic.ts`, `test/guide.test.ts`.
- **Comportamiento** (implementa `useGuideBroadcast`):
  1. `runPreflight()`: `mic_permission` (`getUserMedia`), `mic_level` (VU > −40 dBFS 300 ms), `livekit` (llama a `startSession`, conecta con el token del guía y mide RTT), `worker` (espera `status.state === 'live'` ≤ 8 s), `wake_lock` (aviso, no bloquea). Estado `ready` si 1–4 en `ok`.
  2. `goLive()`: `createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 })` y `publishTrack(track, { name: 'guide-mic', source: Track.Source.Microphone, dtx: true, red: true, audioPreset: AudioPresets.speech })`.
  3. `micLevel` ~30 Hz con `AnalyserNode`; `speaking` local con umbral −45 dBFS 200 ms.
  4. `setMuted`, `pause`/`resume` (`ControlCommand` a `translator`), `monitor(lang)` (suscribe `tr-{lang}` al guía), `end()` (`endSession` y espera `ended` ≤ 6 s).
  5. **Vigilante del worker:** sin `status` durante 10 s → `worker_down` y llamada idempotente a `startSession` cada 10 s hasta recuperar.
- **Pruebas:** unitarias con `Room` falso; integración: `fake-guide` no hace falta aquí; usar Chromium con micrófono falso en un test e2e `specs/realtime/guide.spec.ts`: preflight en verde, `goLive` publica `guide-mic` y el `mock-translator` lo ve suscrito.
- **Aceptación:** tests en verde; **sync** `realtime.guide`.

### A11 · `realtime-client`: driver LiveKit del proyector y *replay* [DEMO] · dom 29, 20:00

- **Archivos:** `packages/realtime-client/src/livekit/projector.ts`, `src/replay/replay-player.ts`, `test/projector.test.ts`.
- **Comportamiento:** token de proyector, sin audio; `lanes` en orden `es` + `targetLangs`; `waiting` mientras el guía no ha hablado nunca; `live` desde el primer `status.guide.speaking`; `summary` al recibir `ended` (pide `sessionSummary`; necesita sesión del guía → si 401, construye el resumen desde el último `status`). **Replay (plan B2):** `startReplay()` desconecta la sala y reproduce la línea de tiempo grabada (`fixtures/demo-replay/timeline.json` copiada al paquete en `prebuild`, la produce B en B13) y su audio (`fixtures/demo-replay/<lang>.wav`), servidos por una ruta de A, `apps/web/src/app/api/v1/replay/[file]/route.ts`, que lee los ficheros de `fixtures/demo-replay/` (incluidos en el despliegue con `outputFileTracingIncludes` en `next.config.ts`; `public/` es de C y no se toca); el audio se reproduce con un `<audio>` por idioma (el proyector usa solo el inglés por los altavoces); estado `replay`. **El *replay* debe funcionar sin internet:** al abrir el proyector se descargan la línea de tiempo y los WAV a memoria (*blobs*) o a `Cache Storage`, de modo que `R` funcione aunque se caiga la red después (prueba: e2e que abre el proyector, pone el contexto `offline` y lanza `startReplay`).
- **Pruebas:** integración con `mock-translator`: 4 carriles con datos; `startReplay` con la línea de tiempo manual de la fase común.
- **Aceptación:** **sync** `realtime.projector`.

### A12 · Reconexión y continuidad [DEMO] · lun 30, 01:00

- **Archivos:** `packages/realtime-client/src/livekit/reconnect.ts`, `src/livekit/clock.ts`, `src/livekit/backfill.ts`, `src/livekit/visibility.ts`, `test/reconnect.test.ts`, `apps/web/e2e/specs/realtime/reconnect.spec.ts`, `tools/loadtest/src/chaos.ts`.
- **Comportamiento** (briefing §2.4):
  1. `RoomEvent.Reconnecting` → `reconnecting` (se conservan subtítulos); `Reconnected` → estado previo + *backfill*.
  2. `Disconnected` con motivo ≠ `CLIENT_INITIATED`: reintentos con espera 0,5/1/2/4/8 s y luego cada 10 s mientras la pestaña esté visible; cada intento pide token nuevo con el mismo `anonId`; `reconnectAttempt` visible.
  3. `offline`/`online` del navegador → `offline` y reintento inmediato al volver.
  4. **Backfill:** tras reconectar, `performRpc(RPC.backfill, { lang, sinceSeq: últimoFinal })` con *timeout* 3 s; pintar sin animación (marcar líneas con `atMs` antiguo); si el RPC falla, seguir sin *backfill*.
  5. **Reloj:** 5 `rg.ping` al conectar, offset con la muestra de menor RTT; repetir cada 60 s; `lagMs` y `atMs` en reloj local.
  6. **iOS en segundo plano:** `visibilitychange` → `hidden`: marcar `backgrounded` al volver si el audio está parado o la sala desconectada; `resumeLocal()` reconecta si hace falta, `startAudio()` y vuelve a pedir el *wake lock*.
  7. Guía: misma lógica de reconexión; mientras reconecta, `reconnecting` con banner; el worker mantiene la sesión (B).
- **Pruebas:**
  - Unitarias con temporizadores falsos: secuencia de esperas; *backfill* deduplica por `seq`.
  - Integración (LiveKit local): `RoomServiceClient.removeParticipant` del oyente → reconecta solo en < 3 s; `docker pause` del contenedor de LiveKit 6 s → `reconnecting` → recupera; subtítulos emitidos durante el corte llegan por *backfill*.
  - E2E (`reconnect.spec.ts`): `context.setOffline(true)` 5 s → banner → vuelve → aparecen los subtítulos perdidos (escenario E4 del briefing).
  - Reinicio del worker: matar `mock-translator` y arrancarlo de nuevo → el guía (`worker_down`) relanza `start` y los oyentes vuelven a recibir en < 15 s.
- **Aceptación:** todas las pruebas en verde; **sync** `realtime.reconnect`.

### A13 · Endpoints internos, *webhook*, métricas, resumen y cuotas [DEMO] · lun 30, 03:00

- **Archivos:** `api/internal/sessions/[sessionId]/metrics/route.ts`, `api/internal/sessions/[sessionId]/summary/route.ts`, `api/internal/livekit/webhook/route.ts`, `apps/web/src/server/usage.ts`.
- **Pasos:** Bearer `INTERNAL_CALLBACK_SECRET`; `MetricsBatch` → `session_metric`; `WorkerSummary` → `broadcast_session.summary`, `ended_at`, `state = 'ended'`, `usage_month` (+ minutos-idioma), `transcript_segment` si `saveTranscript`. `GET /sessions/:id/summary` combina el resumen del worker, `feedback` (media y comentarios) y la BD → `SessionSummarySchema`. *Webhook* con `WebhookReceiver`: `participant_left` de `translator` con la sesión `live` → reintentar `start`; `room_finished` → `ended` si no lo estaba.
- **Pruebas:** firma de *webhook* inválida → 401; resumen completo valida; minutos sumados correctamente.
- **Aceptación:** **sync** `api.metrics`.

### A14 · E2E de tiempo real en CI [DEMO] · lun 30, 06:00

- **Archivos:** `apps/web/e2e/harness/*` (arranque de servicios, usuario de prueba, creación de sesión por API, helpers `joinAsListener(page, code, lang)`), `apps/web/e2e/specs/realtime/{listener,guide,projector,reconnect,errors}.spec.ts`.
- **Escenarios:** E2, E3, E4, E6 y E7 del briefing §12.4 con `mock-translator`, ejecutados en los proyectos `listener-ios`, `listener-android`, `guide`, `projector`. Los selectores usan `data-testid` acordados con C (lista en `apps/web/e2e/harness/testids.ts`, que A publica en A14 y C respeta; si C aún no los ha puesto, el test usa el `<pre>` del *placeholder* y se marca `test.fixme` con referencia a la tarea de C).
- **Aceptación:** job `e2e` en verde en < 12 min; **sync** `e2e.realtime`.

### A15 · Prueba de carga con ≥ 30 oyentes y reconexiones bajo carga [DEMO] · lun 30, 10:00 (local) · mié 2 (LiveKit Cloud)

- **Archivos:** `tools/loadtest/src/index.ts`, `src/bot.ts`, `src/report.ts`, `src/chaos.ts`, `docs/reports/loadtest/<fecha>-<entorno>.md`.
- **Comportamiento:** `pnpm loadtest -- --api <url> --code <CODE> --listeners 40 --langs en:15,fr:10,de:10,es:5 --duration 180 [--chaos 0.2] [--procs 4]`.
  - Cada *bot* (`@livekit/rtc-node`): `anonId` propio, token por la API **pública** (como un móvil), se une, se suscribe a su pista, consume `AudioStream` y mide: tiempo de unión, tiempo hasta la primera trama con energía, huecos de audio > 200 ms, subtítulos finales recibidos por minuto, retraso de subtítulos (con offset de `rg.ping`), reconexiones.
  - `--chaos 0.2`: el 20 % de los *bots* se desconecta al azar (cierre abrupto o `removeParticipant`) una vez por minuto y vuelve a entrar; mide el tiempo de recuperación.
  - Reparte los *bots* en `--procs` procesos (`child_process.fork`), agrega resultados y escribe el informe Markdown + JSON.
  - CPU del worker: lee `process_cpu_seconds_total` de `/metrics` del worker al principio y al final.
- **Criterios (se imprimen como ✅/❌):** ≥ 30 *bots* conectados a la vez (objetivo 40); 0 uniones fallidas; p95 de unión < 5 s; < 1 hueco por minuto y *bot*; con caos, p95 de recuperación < 5 s y sin *bots* perdidos; CPU del worker < 70 % de su asignación.
- **Dónde:** desarrollo con LiveKit de Docker y `mock-translator` (sin coste); una ejecución final el miércoles contra LiveKit Cloud y el worker real (avisando en BLOCKERS al humano antes por el consumo de minutos).
- **Aceptación:** informe con todos los criterios en ✅ en local; **sync** `loadtest.30`; el miércoles, informe de Cloud (`loadtest.cloud`).

### A16 · Pasar del worker simulado al real en el despliegue [DEMO] · cuando B marque `worker.docker`

- **Pasos:** comprobar `worker.docker` y `engine.soniox.tts` en `status/B.json`; lanzar `deploy-translator.yml` con `image=real` (`apps/translator/Dockerfile`, que es de B); `check-staging.sh`; e2e de humo en producción; si falla, volver a `image=mock` en 2 minutos y apuntar en BLOCKERS.
- **Aceptación:** `GET /healthz` del worker real responde con su `version`; un oyente en producción oye voz sintética real; **sync** `deploy.translator`.

### A17 · Herramientas de demo [DEMO] · mar 1, 12:00

- **Archivos:** `scripts/demo-create.ts` (`pnpm demo:create -- --code OVIEDO`): inicia sesión como el usuario demo, crea la sesión con `isDemo` y `customJoinCode`, llama a `prewarm`, imprime `joinUrl`, `projectorUrl` (con la clave) y un QR en la terminal; `scripts/demo-end.ts`; `scripts/demo-health.ts` (todo lo de §10.4 T−30 del briefing que se pueda comprobar por red: worker, LiveKit, BD, sesión, *prewarm*).
- **Aceptación:** dos ejecuciones seguidas no duplican sesiones con el mismo código (termina la anterior); **sync** `demo.tooling`.

### A18 · Seguridad [DEMO] · mar 1, 16:00

- **Archivos:** `apps/web/next.config.ts` (cabeceras), `apps/web/src/server/csp.ts`.
- **Pasos:** CSP con `connect-src` para la app, `wss://*.livekit.cloud` y el dominio del worker no hace falta (el navegador no lo llama); `Permissions-Policy: microphone=(self), screen-wake-lock=(self)`; `Referrer-Policy`; `X-Content-Type-Options`; revisar que ninguna respuesta pública filtra `projector_key_hash` ni datos de otros guías.
- **Pruebas:** test que comprueba las cabeceras; e2e sin errores de CSP en consola.
- **Aceptación:** **sync** `security.headers`.

### A19 · [EXTRA] Vista previa de voces, importación CSV de glosario, descarga de transcripción

- `POST /voices/preview` (proxy al worker `POST /v1/voices/preview` cuando B marque `worker.voices`; caché en memoria por `lang+voice`), `POST /tours/:id/glossary/import` (CSV `term,kind,en,fr,de,it,pt`), `GET /sessions/:id/transcript.txt`.

### A20 · [EXTRA] LiveKit autoalojado de respaldo

- `infra/fly/livekit.fly.toml` + `infra/livekit.yaml` para `livekit-server` en Fly.io (UDP) como plan alternativo documentado si LiveKit Cloud fallase; no se activa salvo decisión humana.

### A21 · [EXTRA] Sentry

- Solo si hay `SENTRY_DSN`; integración en la web y en `realtime-client` (errores de conexión agregados, sin datos personales).

---

## 4. Flujo de git

### 4.1 Preparación (una vez)

```bash
git clone git@github.com:<owner>/radioguia.git && cd radioguia   # o usar el clon existente
git fetch origin --tags && git rev-parse common-done               # debe existir
git worktree add ../radioguia-A origin/main -b feat/A-00-setup
cd ../radioguia-A && pnpm install && pnpm infra:up
```

(Si los tres agentes corren en máquinas distintas, cada uno usa su propio clon; el *worktree* es obligatorio solo si comparten máquina.)

### 4.2 Ciclo por tarea (siempre igual)

```bash
git fetch origin
git switch -c feat/A-05-sesiones origin/main          # una rama por tarea
# … trabajar con commits pequeños: git commit -m "feat(api): crear sesión"
gh pr list --label contract-change --state open      # si hay un PR de contrato abierto que te afecta, espera a que se mezcle
git fetch origin && git rebase origin/main            # rebasar antes del PR
pnpm install && pnpm typecheck && pnpm lint && pnpm test   # y pnpm e2e si tocas realtime-client o rutas
# actualizar docs/plans/status/A.json: currentTask, done += "A05", ready["api.sessions"] si aplica
git push -u origin feat/A-05-sesiones
gh pr create --fill --label A --label demo-critical \
  --title "A05 · Sesiones: crear, abrir, terminar y cliente del worker" --body-file <(…plantilla rellena…)
gh pr merge --auto --squash                           # si responde que no hay auto-merge: scripts/merge-when-green.sh <n>
gh pr checks --watch                                  # esperar; si falla, arreglar en la misma rama y push
```

- **Conflicto en `pnpm-lock.yaml`:** `git checkout --theirs pnpm-lock.yaml` durante el *rebase* (la de `main`), `pnpm install`, `git add pnpm-lock.yaml`, `git rebase --continue`.
- Mientras la CI de tu PR corre, empieza la siguiente tarea en otra rama desde `origin/main` (si depende de la anterior, desde tu rama y rebasa cuando se mezcle).
- **Prohibido:** `git push --force` a `main`, push directo a `main`, desactivar o saltar jobs de CI, `--no-verify`, mezclar sin CI verde.
- Si tu PR deja `main` en rojo (el job de `push` falla): arréglalo en ≤ 30 min o revierte con `gh pr create` de un `git revert`.

### 4.3 Cambiar un contrato

1. Rama `contract/NN-descripcion` desde `origin/main` que **solo** toca `packages/contracts/**` o `packages/realtime-client/src/api.ts` (+ `docs/DECISIONS.md` con el porqué).
2. `pnpm --filter @radioguia/contracts build` actualiza el *snapshot*; tests en verde.
3. `gh pr create --label contract-change` y aviso en BLOCKERS (sección A) "Contrato: … necesita aprobación".
4. Un humano lo aprueba; se mezcla con prioridad. Los tres agentes rebasan.
5. Mientras tanto, A **no** depende del cambio: sigue con otra tarea.

---

## 5. Puntos de sincronización

| Clave en `status/A.json` | Tarea | Qué desbloquea | Quién reacciona y cómo |
| --- | --- | --- | --- |
| `api.sessions` | A05 | B puede probar su worker con `start` real desde la web | B: test de integración web → worker en local |
| `api.join` | A06 | Oyentes reales | C: las pantallas del oyente funcionan sin `MOCK_API` |
| `client.http` | A07 | Datos reales en todas las pantallas | C: probar pantallas con `NEXT_PUBLIC_MOCK_API=0` |
| `deploy.staging` | A08 | Pruebas en móviles reales | Humanos: abrir la URL en iPhone y Android |
| `realtime.listener` / `realtime.guide` / `realtime.projector` | A09–A11 | Pantallas conectadas de verdad | C: probar con `NEXT_PUBLIC_MOCK_REALTIME=0`; no cambia código de C (misma API de *hooks*) |
| `realtime.reconnect` | A12 | Estados `reconnecting`/`backgrounded` reales | C: revisar visualmente esos estados con red real |
| `api.metrics` | A13 | Resumen real de sesión | C: pantalla de resumen con datos reales |
| `e2e.realtime` | A14 | E2E en cada PR | Todos |
| `loadtest.30` / `loadtest.cloud` | A15 | Confianza de escala | Integración |
| `deploy.translator` | A16 | Voz real en producción | Humanos, integración |
| `demo.tooling` | A17 | Ensayos | Integración, humanos |

**De qué depende A** (comprobar con `git show origin/main:docs/plans/status/B.json | jq -r '.ready|keys[]'`):

| Clave de otro flujo | Para qué | Mientras tanto |
| --- | --- | --- |
| B `worker.api` | Probar `start/stop` contra el worker real en local | `mock-translator` |
| B `worker.docker` + `engine.soniox.tts` | A16 | Desplegar `mock-translator` |
| B `replay.assets` | *Replay* real en A11 | Línea de tiempo manual |
| C `ui.testids` | Selectores definitivos en e2e | `test.fixme` + *placeholder* |

---

## 6. Definición de terminado (martes 1/12, 23:59)

- [ ] Tareas A01–A18 mezcladas (A19–A21 opcionales).
- [ ] En producción con HTTPS: un guía real crea una sesión desde la web, 3 móviles reales (al menos un iPhone) entran por QR en 3 idiomas, oyen y leen, y uno de ellos sobrevive a 10 s en modo avión y recupera los subtítulos perdidos.
- [ ] Informe de carga local con ≥ 30 *bots* (objetivo 40) todo en ✅, con caos del 20 %.
- [ ] CI con e2e de tiempo real en verde en < 12 min.
- [ ] `pnpm demo:create -- --code OVIEDO` deja la demo lista en < 1 min.

**Demo verificable de A:** `pnpm infra:up && pnpm dev` + `pnpm loadtest -- --api http://localhost:3000 --code OVIEDO --listeners 40 --chaos 0.2 --duration 120` imprime todos los criterios en ✅ mientras la pantalla *placeholder* del proyector muestra el número de oyentes subiendo.

---

## 7. Si te atascas

**Para y documenta** (no improvises) cuando:
- llevas **45 minutos o dos enfoques distintos** sin avanzar en el mismo problema;
- necesitas cambiar algo en una carpeta que no es tuya;
- crees que hace falta cambiar un contrato;
- falta una clave, una cuenta o un permiso;
- la documentación oficial contradice al briefing de forma que cambia el diseño.

**Qué hacer:**
1. Entrada en `docs/plans/BLOCKERS.md`, sección A, encima de `<!-- fin-A -->`, con el formato de la plantilla (qué falta, qué has intentado, qué necesitas y de quién, qué haces mientras tanto). PR propio pequeño (`feat/A-blocker-…`) para que llegue a `main`.
2. `gh issue create --label blocker --label A --title "…" --body "…"` (aviso al humano).
3. Si es un contrato: abre el PR `contract/*` (§4.3) y sigue con otra tarea.
4. Si es de otro flujo: issue con `needs-B` o `needs-C`; usa el mock y continúa.
5. Pasa a la **siguiente tarea independiente** del plan. Nunca dejes `main` en rojo ni ramas a medias sin nota.

**Orden de recorte si vas tarde** (sin romper nada): A21 → A20 → A19 → caos de A15 (dejar solo 30 *bots* sin caos) → *webhook* de A13 (el vigilante del guía en A10 ya cubre la recuperación) → A18 parcial (solo cabeceras básicas). Nunca recortar A05, A06, A08, A09, A12 ni A15 (sin caos).
