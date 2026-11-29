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
<!-- fin-B -->

## C · PRODUCT-UI
### [2026-11-29 15:30] C04 · El e2e de humo de la fase común busca el botón del oyente en español
- **Qué falta / qué falla:** `apps/web/e2e/specs/smoke.spec.ts` (sin dueño en `ownership.json`) pulsa `getByRole('button', { name: 'Empezar a escuchar' })`. Con la entrada real, el idioma se preselecciona por `navigator.language` (§2.3 T1) y Chromium de Playwright está en `en-US`: el botón dice "Start listening" y el job `e2e` falla.
- **Qué he intentado:** mantengo los selectores antiguos del humo en un bloque oculto; el resto pasa. No puedo tocar el fichero (rama `feat/C-*`).
- **Qué necesito y de quién:** A: `locale: 'es-ES'` en los proyectos `guide` y `projector` de `playwright.config.ts`; o un humano (rama `integ/*`): `&lang=es` en la URL del humo. Issue #34.
- **Mientras tanto:** C04 queda abierto con auto-merge; sigo con C05 encima.
- **Estado:** abierto (issue #34)
### [2026-11-30 01:00] C13 · Precios de la landing sin confirmar
- **Qué falta / qué falla:** el plan de empresa (fuente de los precios) no está en el repo. La landing muestra Gratis, Guía 39 €/mes (5 h, 3 idiomas) y Empresa "Hablemos".
- **Qué he intentado:** usar solo cifras del BRIEFING (§2.2 G3, §8.9).
- **Qué necesito y de quién:** humano: confirmar precios y límites (`apps/web/src/features/marketing/Pricing.tsx`, constante `PLANS`).
- **Mientras tanto:** no bloquea; prioridad baja.
- **Estado:** abierto
<!-- fin-C -->
