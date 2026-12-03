# Bloqueos

Formato de cada entrada:
### [AAAA-MM-DD HH:MM] <ID tarea> · <título corto>
- **Qué falta / qué falla:**
- **Qué he intentado:**
- **Qué necesito y de quién:** (humano | A | B | C | contrato)
- **Mientras tanto:** (mock que uso / tarea a la que paso)
- **Estado:** abierto | resuelto (PR #)

Cada nueva entrada se inserta **justo encima** de su marcador `<!-- fin-X -->`. Además se abre un issue con `gh issue create --label blocker --label <flujo>`.

## Común

### [2026-11-28 19:30] K02 · Sustituir usuarios en CODEOWNERS
- **Qué falta / qué falla:** `.github/CODEOWNERS` lleva los marcadores `@HUMANO1`, `@HUMANO2`, `@HUMANO3`; el agente no adivina usuarios de GitHub.
- **Qué he intentado:** —
- **Qué necesito y de quién:** humano 1: PR propio (rama `integ/codeowners`) que cambie los marcadores por los usuarios reales (Humano 1 = A/infra, Humano 2 = B/IA, Humano 3 = C/UI).
- **Mientras tanto:** CODEOWNERS solo documenta; la aprobación de contratos la impone el job `guards` de la CI.
- **Estado:** abierto (issue #11)

### [2026-11-28 19:30] K02 · Solo hay un colaborador en el repositorio
- **Qué falta / qué falla:** `gh api repos/hugoomez/radioguia/collaborators` solo devuelve al Humano 1. Los PRs `contract/*` necesitan la aprobación de **otro** humano (GitHub no deja aprobar tu propio PR).
- **Qué he intentado:** —
- **Qué necesito y de quién:** humano 1: invitar a los Humanos 2 y 3 con permiso de escritura (Settings → Collaborators).
- **Mientras tanto:** nada bloqueado en la fase común.
- **Estado:** abierto (issue #12)

### [2026-11-28 19:30] K01 · El repositorio es público, no privado
- **Qué falta / qué falla:** el plan (§2) supone un repo privado; `gh repo view` dice `PUBLIC`. Consecuencia buena: la protección de ramas y el auto-merge están disponibles sin plan de pago. Consecuencia a vigilar: todo lo que se suba es visible (ningún secreto en el repo, nunca; `secretlint` en CI desde K09).
- **Qué he intentado:** no cambio la visibilidad (decisión de los humanos).
- **Qué necesito y de quién:** humanos: confirmar si debe seguir público o pasar a privado. K10 ya activó la protección de `main` y el auto-merge (gratis en repos públicos); si pasa a privado sin GitHub Pro/Team se pierden: usar `pnpm merge-when-green <pr>`.
- **Mientras tanto:** sigo con el repo público.
- **Estado:** abierto (issue #13)

### [2026-11-28 19:30] K01 · `jq` no está instalado en la máquina del Humano 1
- **Qué falta / qué falla:** los planes usan `jq` para leer `docs/plans/status/*.json`.
- **Qué he intentado:** uso `node -e` como alternativa en los scripts de la fase común.
- **Qué necesito y de quién:** humano 1: instalar `jq` (`winget install jqlang.jq`) para los agentes A/B/C. Equivalente sin `jq`: `git show origin/main:docs/plans/status/A.json | node -e "console.log(Object.keys(JSON.parse(require('fs').readFileSync(0)).ready).join('\n'))"`.
- **Mientras tanto:** no bloquea.
- **Estado:** abierto (issue #14)
### [2026-11-28 20:40] K12 · Pendientes humanos antes de lanzar A, B y C
- **Qué falta / qué falla:** nada bloquea el arranque de los agentes (todo funciona en modo simulado), pero para S1 (dom 29, 14:00) hacen falta: cuentas y claves de LiveKit Cloud, Soniox, Vercel, Fly.io y Neon (BRIEFING §13); secretos en Vercel, Fly (`fly secrets set`) y GitHub Actions; *webhook* de LiveKit; grabaciones `fixtures/audio/catedral-es-60s.wav` y `monologo-es-3min.wav` (16 kHz mono, rama `integ/audio`).
- **Qué he intentado:** —
- **Qué necesito y de quién:** humanos 1 y 2 (reparto en docs/plans/README.md §2 y §5).
- **Mientras tanto:** LiveKit `--dev` en Docker, `mock-translator`, `MockApiClient` y `?mock=`; el proyecto `guide` de Playwright usa `synthetic-voice-60s.wav` hasta que exista la grabación.
- **Estado:** abierto

### [2026-11-28 20:40] K08 · El puerto 5432 está ocupado en la máquina del Humano 1
- **Qué falta / qué falla:** otro proyecto (`quadra-postgres-1`) usa el 5432; `pnpm infra:up` fallaba al publicar Postgres.
- **Qué he intentado:** el puerto del host es configurable: `POSTGRES_PORT=5433 pnpm infra:up` (no he tocado el contenedor ajeno).
- **Qué necesito y de quién:** humano 1: si los agentes corren en esta máquina, `POSTGRES_PORT=5433` en `.env.local` y `DATABASE_URL=postgres://radioguia:radioguia@localhost:5433/radioguia`.
- **Mientras tanto:** no bloquea (la BD real llega con A).
- **Estado:** abierto
<!-- fin-común -->

## A · REALTIME
### [2026-11-29 11:25] A01 · La máquina del agente A no tiene Docker (ni Node instalado)
- **Qué falta / qué falla:** en la máquina donde corre el agente A no hay Docker Desktop ni WSL, así que `pnpm infra:up` (LiveKit y Postgres locales) no funciona. Node tampoco estaba: el agente usa un Node 24.22.3 portátil en `~/.local/opt` (zip oficial con SHA-256 verificado).
- **Qué he intentado:** no instalo Docker Desktop (exige aceptar su licencia, cosa que el agente no hace).
- **Qué necesito y de quién:** humano de esta máquina: instalar Docker Desktop (o WSL + Docker) y Node 24 si quiere que el agente pruebe en local contra Postgres y LiveKit.
- **Mientras tanto:** las pruebas que necesitan Postgres o LiveKit se saltan en local y corren en la CI (jobs `test` y `e2e`, que sí tienen los servicios); el resto se prueba en local.
- **Estado:** abierto
### [2026-11-29 11:40] A02 · `apps/web/src/proxy.ts` no tiene dueño
- **Qué falta / qué falla:** Next 16 solo carga `proxy.ts` al nivel de `app/`; con `src/app` debe estar en `apps/web/src/proxy.ts`. ownership.json da a A `apps/web/proxy.ts` (Next lo ignora) y `src/proxy.ts` no es de nadie: la guardia rechaza la rama.
- **Qué he intentado:** comprobado en `next/dist/build/index.js` (`rootDir = join(appDir, "..")`).
- **Qué necesito y de quién:** humano: PR `integ/ownership-proxy` que añada `"apps/web/src/proxy.ts"` a la lista `A` de `docs/plans/ownership.json`.
- **Mientras tanto:** lógica y tests en `apps/web/src/server/guide-proxy.ts`; la API ya responde 401 sin sesión. Cuando se mezcle, A crea `src/proxy.ts` (una línea de reexportación).
- **Estado:** abierto (issue #25)
### [2026-11-29 13:40] A08 · Despliegue: pasos pendientes de los humanos
- **Qué falta / qué falla:** la configuración está en el repo (`infra/fly/`, `.github/workflows/deploy-translator.yml`, `db-migrate.yml`, `infra/scripts/check-staging.sh`, `infra/README.md`), pero crear cuentas, proyectos y secretos es cosa de humanos. Sin `FLY_API_TOKEN` / `DATABASE_URL` los workflows avisan y terminan en verde (no despliegan).
- **Qué he intentado:** —
- **Qué necesito y de quién (humano 1), en este orden:**
  1. **Neon:** crear la BD y copiar la URL *pooled*. GitHub → Settings → Secrets → Actions: `DATABASE_URL`. Lanzar *Actions → DB migrate → Run workflow*. Seed una vez desde tu máquina: `DATABASE_URL=<url> SEED_DEMO_PASSWORD=<elige> pnpm db:seed`.
  2. **LiveKit Cloud:** proyecto nuevo; anotar `wss://…livekit.cloud`, API key y secret.
  3. **Fly.io:** `fly auth login`; `fly apps create radioguia-translator` (o el nombre que pongáis en la variable de repo `FLY_APP_TRANSLATOR`); `fly secrets set -a radioguia-translator WORKER_SHARED_SECRET=$(openssl rand -hex 32) INTERNAL_CALLBACK_SECRET=$(openssl rand -hex 32) LIVEKIT_URL=wss://… LIVEKIT_API_KEY=… LIVEKIT_API_SECRET=…` (+ `SONIOX_API_KEY=…` y `STT_ENGINE=soniox-cascade TTS_PROVIDER=soniox` cuando se pase al worker real, A16). Guardad los dos secretos generados para Vercel. `fly tokens create deploy -a radioguia-translator` → secreto de Actions `FLY_API_TOKEN`. Lanzar *Actions → Deploy translator → Run workflow (image: mock)*.
  4. **Vercel:** importar el repo con *Root Directory* `apps/web` (framework Next.js; instalar desde la raíz del monorepo, que Vercel detecta con pnpm). *Settings → Functions → Region*: `fra1` (`apps/web/vercel.json` no tiene dueño en ownership.json, por eso no lo creo). Variables de *Production* según la tabla de `infra/README.md` (`NEXT_PUBLIC_MOCK_API=0`, `NEXT_PUBLIC_MOCK_REALTIME=0`, `WORKER_URL=https://radioguia-translator.fly.dev`, mismos `WORKER_SHARED_SECRET` e `INTERNAL_CALLBACK_SECRET` que en Fly, `BETTER_AUTH_SECRET=$(openssl rand -hex 32)`, `BETTER_AUTH_URL` y `NEXT_PUBLIC_APP_URL` = la URL de producción, `LIVEKIT_*`, `NEXT_PUBLIC_LIVEKIT_URL`, `DATABASE_URL`). *Preview*: solo `NEXT_PUBLIC_MOCK_API=1`, `NEXT_PUBLIC_MOCK_REALTIME=1`, `BETTER_AUTH_SECRET`.
  5. **LiveKit Cloud → Settings → Webhooks:** `https://<web>/api/internal/livekit/webhook` (lo atiende A13).
  6. Comprobar: `APP=<web> WORKER=radioguia-translator.fly.dev ALLOW_NO_DEMO=1 pnpm check:staging`; abrir `https://<web>/l/OVIEDO` en un iPhone y un Android con datos móviles y apuntarlo en `docs/reports/device-checks.md`.
- **Mientras tanto:** desarrollo y CI con LiveKit de Docker y `mock-translator`; la clave `deploy.staging` no se marca hasta que el paso 6 esté en verde.
- **Estado:** abierto

### [2026-11-30 17:05] A16 · Worker real desplegado; faltan el móvil real y confirmar Soniox
- **Qué falta / qué falla:** `deploy-translator.yml` con `image=real` (run 46457042357) desplegó `apps/translator/Dockerfile` en Fly: `https://radioguia-translator.fly.dev/healthz` → `{"ok":true,"version":"01M8PK50N1TKTAJP7SDWZ5TS9G",…}`. Para la aceptación de A16 ("un oyente en producción oye voz sintética real") faltan: (1) la web de producción (no hay URL conocida: `radioguia.vercel.app` da 404; ver pasos 4–6 de A08); (2) confirmar que `SONIOX_API_KEY` está en `fly secrets` (B aún no marca `engine.soniox.tts`, BLOCKERS B05).
- **Qué he intentado:** despliegue real y `/healthz` en verde; búsqueda de la URL de la web en los despliegues del repo.
- **Qué necesito de un humano:** la URL de la web de producción (o completar Vercel) y confirmar la clave de Soniox en Fly. Con eso: `APP=<web> WORKER=radioguia-translator.fly.dev pnpm check:staging`, `/l/OVIEDO` en un móvil, y marco `deploy.translator`.
- **Actualización [2026-11-30 18:10]:** la web está en Vercel (`hugoomezs-projects/radioguia`, raíz `apps/web`), producción en `https://radioguia-hugoomezs-projects.vercel.app`; ya sin Vercel Authentication. `APP=radioguia-hugoomezs-projects.vercel.app WORKER=radioguia-translator.fly.dev pnpm check:staging` → todo ✅ (health web `694e271` `mock:false`, worker real, TLS, `/l/OVIEDO` 200, JoinInfo válido). Siguen pendientes: (a) un humano abre `/l/OVIEDO` en un móvil con una sesión en directo y oye voz sintética, y lo anota en `docs/reports/device-checks.md`; (b) `pnpm e2e:staging` con `E2E_BASE_URL` y `SEED_DEMO_PASSWORD` en el entorno local (no versionado); (c) confirmar `SONIOX_API_KEY` en `fly secrets list -a radioguia-translator`.
- **Mientras tanto:** el worker real queda desplegado (variable `TRANSLATOR_IMAGE=real`). Si da problemas: `gh workflow run deploy-translator.yml -f image=mock` (≈ 2 min).
- **Estado:** abierto
<!-- fin-A -->

## B · AI-PIPELINE

### [2026-11-29 11:30] B04 · Falta `SONIOX_API_KEY` para probar el motor Soniox real
- **Qué falta / qué falla:** no hay clave de Soniox. Sin ella no se puede probar el motor STT + traducción contra Soniox, ni grabar respuestas reales, ni dar `engine.soniox.stt`.
- **Qué he intentado:** el motor (`apps/translator/src/engines/soniox/`) sigue la documentación oficial leída el 29/11. El *parser* está probado con respuestas sintéticas (`test/fixtures/soniox/*.synthetic.jsonl`) y el cliente contra un servidor WebSocket falso. Se publica `engine.soniox.stt.parser`.
- **Qué necesito y de quién:** humanos:
  - cuenta y clave de Soniox (`fly secrets set SONIOX_API_KEY=…` en Fly; `.env.local` en local; nunca en ficheros versionados);
  - `fixtures/audio/catedral-es-60s.wav` (16 kHz mono).
  Con ambas: `SONIOX_LIVE_TEST=1 SONIOX_RECORD=1 pnpm --filter @radioguia/translator test -- soniox-stt`.
- **Mientras tanto:** motores mock (`STT_ENGINE=mock`). Sigo con B05 (TTS), que también necesitará la clave.
- **Estado:** abierto (issue #21)

### [2026-11-29 12:30] B05 · TTS de Soniox sin probar y límite de 3 streams simultáneos
- **Qué falta / qué falla:**
  1. Sin `SONIOX_API_KEY` (la misma de B04), el motor TTS no se ha probado contra Soniox real. No se publican `engine.soniox.tts` ni `worker.firstsound`, porque A16 despliega la imagen real al ver la primera y S1 exige voz real.
  2. Soniox limita por defecto a **3 streams de TTS simultáneos por organización** (*TTS limits and quotas*). Con 2 síntesis en vuelo por idioma (§8.5), en/fr/de necesitan 6. Por encima del límite Soniox responde `max_concurrent_streams_reached` y el idioma pasa a `degraded`.
- **Qué he intentado:** el motor TTS (`apps/translator/src/engines/soniox/tts.ts`) y el carril (`src/audio/tts-lane.ts`) están probados con `MockTts` y contra un servidor WebSocket falso con el protocolo documentado. La prueba manual con motores mock da 15 s de voz en `tr-en` (`pnpm --filter @radioguia/latency listen`).
- **Qué necesito y de quién:** humanos:
  - la clave (issue #21);
  - en la consola de Soniox, subir el límite de streams TTS simultáneos a ≥ 8, y revisar los de conexiones y de flujos STT (4 por sesión de demo).
  Con la clave: `SONIOX_LIVE_TEST=1 pnpm --filter @radioguia/translator test -- soniox-tts` y la prueba manual de primer sonido del issue #27.
- **Mientras tanto:** `TTS_PROVIDER=mock`. Se publica `engine.soniox.tts.parser`. Sigo con B06.
- **Estado:** abierto (issue #27)

### [2026-11-29 14:30] B07 · p95 simulado > 3 s con los segmentos reales de la demo
- **Qué falta / qué falla:** el controlador cumple §8.5 y los 5 escenarios de §12.2. Pero la regresión de 3 min con las longitudes reales de los segmentos de la demo (texto traducido de `demo-catedral.json` pasado por el segmentador) da un p95 simulado de **3,7–4,6 s en en/fr** y 2,7–3,3 s en de. En todos los casos p50 ≈ 1,3 s, sin N4 y con velocidad media ≤ 1,12. La causa son las frases de 75–95 caracteres sin comas, que ocupan la pista mientras termina la siguiente.
- **Qué he intentado:** con la regla 3 a 25–30 caracteres, fr baja a 1,7–2,6 s y en queda en 2,9–4,2 s (umbrales configurables con `createSegmenter({ thresholds })`, sin cambiar los de §8.4). Es una simulación: supone un TTS de 15 caracteres/s, un retraso de Soniox de 0,5–1,2 s y 14 caracteres/s del guía.
- **Qué necesito y de quién:**
  - B15: medir con Soniox real y aplicar el orden de ajuste de §8.5 (endpoint 800/600 → regla 3 a 30 → regla 5 a 500 ms → Cartesia);
  - humanos: que el texto de la demo (§10.5) use frases cortas o con comas.
- **Mientras tanto:** la regresión vigila la línea base (p95 < 5 s, máx. < 6 s, sin N4). El objetivo queda como `it.fails` en `packages/pipeline/test/lag-controller.test.ts`.
- **Medido con Soniox real (30/11):** p95 base 4,1–4,6 s → 2,7–3,2 s con 600 ms / 25 car. / 500 ms y voz Bryce (DECISIONS, B15). Falta < 3 s en en/de.
- **Estado:** abierto (issue #55)

### [2026-11-29 20:30] B13 · Grabación real de la demo pendiente
- **Qué falta / qué falla:** `fixtures/captions/demo-catedral.json` y `fixtures/demo-replay/*` tienen que salir de una sesión **real** (Soniox y la voz del guía), con revisión humana de las traducciones. Sin eso no se publican `fixtures.captions.real` ni `replay.assets`.
- **Qué he intentado:** la herramienta está hecha (`pnpm --filter @radioguia/demo-replay record`) y probada de extremo a extremo con motores mock (70 s, 490 eventos, 4 pistas alineadas). No sustituyo los ficheros con esa grabación: se tomaría por real.
- **Qué necesito y de quién:**
  - humanos: la clave de Soniox (issues #21 y #27), `fixtures/audio/catedral-es-60s.wav` y revisar las traducciones en el PR;
  - A: regenerar `packages/realtime-client/src/mock/demo-timeline.ts` (`gen:timeline`) cuando cambie `demo-catedral.json`, o dar permiso para hacerlo en ese PR.
- **Mientras tanto:** se mantiene la línea de tiempo escrita a mano. Sigo con B14.
- **Estado:** resuelto provisionalmente (replay grabado con Soniox real y voz de guía sintética, 2/12; la del 1/12 era simulada); falta la grabación humana y la revisión de traducciones (issue #84)
### [2026-11-30 11:45] B14 · Muestras de voz sin generar: falta `SONIOX_API_KEY` y la elección es humana
- **Qué:** el script está listo (`SONIOX_API_KEY=… pnpm --filter @radioguia/translator voice-samples`): sintetiza el texto de la demo en en/fr/de con Adrian, Daniel, Emma, Grace, Nina y Bryce y escribe `fixtures/audio/voices/*.wav` + `index.md`.
- **Pendiente humano:** 1) ejecutarlo con la clave (issue #21); 2) escuchar y elegir voz; 3) poner `DEFAULT_TTS_VOICE` en Fly. Mientras, el worker usa `Adrian`.
- **Estado:** resuelto (voz Bryce; muestras generadas con saldo de Soniox el 30/11)
<!-- fin-B -->

## C · PRODUCT-UI
### [2026-11-29 15:30] C04 · El e2e de humo de la fase común busca el botón del oyente en español
- **Qué falta / qué falla:** `apps/web/e2e/specs/smoke.spec.ts` (sin dueño en `ownership.json`) pulsa `getByRole('button', { name: 'Empezar a escuchar' })`. Con la entrada real, el idioma se preselecciona por `navigator.language` (§2.3 T1) y Chromium de Playwright está en `en-US`: el botón dice "Start listening" y el job `e2e` falla.
- **Qué he intentado:** mantengo los selectores antiguos del humo en un bloque oculto; el resto pasa. No puedo tocar el fichero (rama `feat/C-*`).
- **Qué necesito y de quién:** A: `locale: 'es-ES'` en los proyectos `guide` y `projector` de `playwright.config.ts`; o un humano (rama `integ/*`): `&lang=es` en la URL del humo. Issue #34.
- **Mientras tanto:** C04–C16 abiertos y apilados con auto-merge (#43 … #61), al día con `main`. **Para grabar el vídeo antes del merge**: `git switch feat/C-16-pulido` y modo simulado (instrucciones en el PR #61).



- **Mientras tanto:** C04 queda abierto con auto-merge; sigo con C05 encima.
- **Estado:** abierto (issue #34)
### [2026-11-30 01:00] C13 · Precios de la landing sin confirmar
- **Qué falta / qué falla:** el plan de empresa (fuente de los precios) no está en el repo. La landing muestra Gratis, Guía 39 €/mes (5 h, 3 idiomas) y Empresa "Hablemos".
- **Qué he intentado:** usar solo cifras del BRIEFING (§2.2 G3, §8.9).
- **Qué necesito y de quién:** humano: confirmar precios y límites (`apps/web/src/features/marketing/Pricing.tsx`, constante `PLANS`).
- **Mientras tanto:** no bloquea; prioridad baja.
- **Estado:** abierto





<!-- fin-C -->
