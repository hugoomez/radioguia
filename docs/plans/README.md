# Planes de implementación de Radioguía — cómo lanzarlos

Este directorio convierte `docs/BRIEFING.md` en trabajo para **cuatro sesiones de Claude Code**: una fase común (un agente) y tres flujos en paralelo (agentes A, B y C), más una fase de integración. Aquí se explica el orden, cómo se coordinan sin hablar entre ellos y qué hace cada humano.

| Fichero | Para quién | Contenido |
| --- | --- | --- |
| `00-COMMON.md` | Agente común | Monorepo, contratos congelados, mocks, CI, protección de `main`, herramientas de diseño |
| `A-REALTIME.md` | Agente A | BD, auth, API, LiveKit, capa cliente de tiempo real y reconexión, despliegue HTTPS, prueba de carga |
| `B-AI-PIPELINE.md` | Agente B | Worker de traducción: Soniox STT/traducción/TTS, segmentación, control del retraso, banco de pruebas de retraso, informe de costes, grabaciones de la demo |
| `C-PRODUCT-UI.md` | Agente C | Todas las pantallas: oyente, guía, proyector, landing; sistema de diseño y revisión visual |
| `INTEGRATION.md` | A (integrador), todos, humanos | E2E completo, ensayos, plan B, dispositivos reales, pulido, congelación |
| `ownership.json` | CI y agentes | Qué carpetas son de quién (lo crea la fase común) |
| `BLOCKERS.md` | Agentes → humanos | Bloqueos (lo crea la fase común) |
| `status/{A,B,C}.json` | Agentes | Señales de los puntos de sincronización (lo crea la fase común) |

---

## 1. Reparto y por qué

| Flujo | Qué construye | Carpetas principales |
| --- | --- | --- |
| **A · REALTIME** | Todo lo que conecta: BD, API, tokens y salas de LiveKit, `packages/realtime-client` (los *hooks* que usan las pantallas, con reconexión y *backfill*), despliegue, carga | `packages/db`, `packages/realtime-client`, `apps/web/src/{app/api,server,lib}`, `infra/`, `tools/{loadtest,fake-guide}`, `.github/` |
| **B · AI-PIPELINE** | El worker que traduce y su banco de pruebas | `apps/translator`, `packages/pipeline`, `tools/{latency,mock-translator,demo-replay}`, `fixtures/` |
| **C · PRODUCT-UI** | Todo lo que se ve | `apps/web/src/{app/(rutas),components,features,styles}`, `packages/i18n`, `docs/design` |

**Cambio respecto al briefing:** las letras del briefing (§0, §5, Anexo A) eran otras, y los *hooks* de LiveKit del navegador estaban en la carpeta de la interfaz. Los he movido a un paquete de A (`packages/realtime-client`) con una API congelada, para que A pueda responder de las reconexiones y C se dedique solo al diseño. La fase común añade un aviso al briefing con este cambio.

**Cómo se evita que se pisen:**
1. **Propiedad de carpetas** en `ownership.json`, comprobada por la CI en cada PR (una rama `feat/A-…` que toque una carpeta de C falla).
2. **Contratos congelados** desde la primera hora (`packages/contracts` y la API de `packages/realtime-client/src/api.ts`). Cambiarlos exige una rama `contract/*` con solo esos ficheros y la **aprobación de un humano**; se mezcla antes que nada y todos rebasan.
3. **Mocks en cada frontera:** la web funciona sin API (`MockApiClient`) y sin LiveKit (`?mock=…`); la API funciona sin el worker real (`mock-translator`); el worker funciona sin la web (`dev-start.ts`) y sin Soniox (motores *mock*).
4. **Dependencias instaladas de antemano** en la fase común, para que casi nadie toque el *lockfile*.

---

## 2. Antes de empezar (humanos, sábado 28 por la tarde)

### 2.1 Reparto de humanos

| Humano | Supervisa | Además |
| --- | --- | --- |
| **Humano 1** | Fase común y Agente A | Dueño del repo de GitHub; cuentas de LiveKit, Vercel, Fly.io, Neon; secretos de GitHub Actions; aprobar PRs de contratos de B o C |
| **Humano 2** | Agente B | Cuenta de Soniox (saldo, petición de región UE, límites); **grabar los audios** de `fixtures/audio`; elegir la voz; revisar traducciones en/fr/de; aprobar PRs de contratos de A o C |
| **Humano 3** | Agente C | Revisión de diseño (mirar las capturas de los PRs y comentar); probar en móviles reales; preparar el vídeo; aprobar PRs de contratos de A o B |

Cada agente corre en la máquina (y con la cuenta de GitHub) de su humano. Así, cualquier PR de contrato lo puede aprobar otro humano (GitHub no deja aprobar tu propio PR).

### 2.2 Lista de comprobación

- [ ] Repo privado `radioguia` creado por el Humano 1, con `docs/BRIEFING.md` y `docs/plans/*.md` en `main`; los otros dos humanos con permiso de escritura.
- [ ] Plan de GitHub que permita protección de ramas en privado (Pro/Student Pack, o una organización con GitHub Team/Education). Sin él no hay auto-merge: se usa `scripts/merge-when-green.sh` (ver 00-COMMON K10).
- [ ] En las tres máquinas: Node 24, Docker en marcha, `gh auth login` hecho, Claude Code actualizado, `jq`.
- [ ] Cuentas (§13 del briefing) creadas por los humanos; **los agentes nunca crean cuentas**. Para la fase común no hace falta ninguna; para el domingo por la mañana, sí: LiveKit Cloud, Soniox, Vercel, Fly.io, Neon.
- [ ] Grabaciones (Humano 2, antes del domingo a las 12:00), WAV de 16 kHz mono, en un sitio tranquilo y luego con algo de ruido de calle:
  - `catedral-es-60s.wav`: el texto de §10.5 del briefing leído con naturalidad (~45 s).
  - `monologo-es-3min.wav`: 3 minutos seguidos sobre Oviedo, sin pausas largas (el texto lo genera B en B08 si lo pedís; o improvisado como en una visita real).
  - Se entregan al Agente B poniéndolos en `fixtures/audio/` en un PR del humano (rama `integ/audio`), o subiéndolos a su worktree.

---

## 3. Lanzamiento

### 3.1 Fase común (sábado 28, ~19:00 → ~01:00)

En la máquina del Humano 1:

```bash
git clone git@github.com:<owner>/radioguia.git && cd radioguia
claude --permission-mode acceptEdits
```

Prompt:

> Eres el **agente común** del proyecto Radioguía. Lee enteros `docs/BRIEFING.md` y `docs/plans/00-COMMON.md`. Ejecuta las tareas K01 a K12 en orden, un PR por tarea, siguiendo el flujo de git de su §3. No me hagas preguntas: si algo te bloquea, sigue su §6 (anota en `docs/plans/BLOCKERS.md` y pasa a la siguiente). Nunca crees cuentas ni escribas secretos. Termina creando la etiqueta `common-done` y dame un resumen del estado de cada punto de su §1.

El Humano 1 vigila los primeros 20 minutos (permisos de herramientas, `gh`) y luego revisa de vez en cuando `gh pr list` y `BLOCKERS.md`. Al acabar: sustituir `@HUMANO1/2/3` en `.github/CODEOWNERS` por los usuarios reales (PR del humano).

### 3.2 Los tres flujos (en cuanto exista `common-done`)

Cada humano, en su máquina:

```bash
git clone git@github.com:<owner>/radioguia.git radioguia && cd radioguia
git fetch --tags && git rev-parse common-done            # debe existir
git worktree add ../radioguia-X origin/main -b feat/X-00-setup   # X = A, B o C
cd ../radioguia-X && pnpm install && pnpm infra:up
claude --permission-mode acceptEdits
```

(Si los tres agentes corren en la **misma** máquina, un clon y tres *worktrees*; el puerto de la web de cada uno se cambia con `PORT=3001/3002/3003 pnpm dev`, y comparten el Docker de LiveKit y Postgres.)

Prompt (cambiando la letra y el fichero):

> Eres el **Agente A (REALTIME)** del proyecto Radioguía. Lee enteros `CLAUDE.md`, `docs/BRIEFING.md`, `docs/plans/00-COMMON.md` (§0 y los contratos de K03) y **`docs/plans/A-REALTIME.md`**. Ejecuta las tareas de tu plan en orden, una por PR, con el flujo de git de su §4 (rama propia, rebase sobre `origin/main`, `gh pr create`, `gh pr merge --auto --squash`, esperar la CI). Antes de cada tarea, mira `docs/plans/status/*.json` para saber qué tienen listo los demás y usa los mocks si algo falta. Al terminar cada tarea, actualiza `docs/plans/status/A.json` en el mismo PR. No me hagas preguntas: si te atascas, sigue la §7 de tu plan. Nunca crees cuentas, nunca aceptes términos, nunca introduzcas pagos, nunca escribas secretos en ficheros versionados, nunca toques carpetas de otro agente ni los contratos fuera de una rama `contract/*`. Si te quedas sin contexto, retoma desde `currentTask` y `done` de tu `status/A.json`.

Para el **Agente C**, además, antes del prompt: `/plugin install frontend-design@claude-plugins-official` (si no viene ya activado por `.claude/settings.json`) y comprobar `claude mcp list`.

**Reanudar un agente** (se le acabó el contexto o se cerró la terminal): misma carpeta, `claude --continue` o una sesión nueva con el mismo prompt; el `status/X.json` y los PRs abiertos le dicen dónde estaba.

### 3.3 Orden y solapes

```
sáb 28   19:00 ───────── Fase común (1 agente) ───────── ~01:00  tag common-done
dom 29   01:00 ═══ A ═════════════════════════════════════════════════════════════╗
         01:00 ═══ B ═════════════════════════════════════════════════════════════╣ paralelo
         01:00 ═══ C ═════════════════════════════════════════════════════════════╣ (≈ 3 días)
lun 30                       13:00 vídeo (humanos) · noche entrega                 ║
mar 1                                              tarde: primer e2e completo ═══╝ 23:59
mié 2   ══ INTEGRATION (A integra; A, B, C arreglan lo suyo; humanos ensayan) ══
jue 3   ══ ensayos · pulido ══ 18:00 congelación (tag demo-2026-12-04)
vie 4   DEMO
```

---

## 4. Puntos de sincronización

Los agentes no hablan entre ellos: se coordinan por **lo que hay en `main`**. Cada uno publica claves en su `docs/plans/status/X.json` en el mismo PR que termina la capacidad. Para comprobar:

```bash
git fetch -q origin && git show origin/main:docs/plans/status/B.json | jq -r '.ready|keys[]'
```

### 4.1 Hitos compartidos

| Hito | Objetivo | Se considera alcanzado cuando están en `main` | Qué se verifica (humano) |
| --- | --- | --- | --- |
| **S0 · Arranque** | sáb 28 ~01:00 | etiqueta `common-done` | CI verde; `/l/OVIEDO?mock=demo` avanza; `pnpm smoke:realtime` en verde |
| **S1 · Primer sonido** | dom 29, 14:00 | A `api.sessions`, `api.join`, `realtime.listener`, `deploy.staging` · B `worker.firstsound` · C `ui.listener.join` | En un móvil real, por HTTPS, se oye la traducción al inglés de una frase del guía y se ven los subtítulos |
| **S2 · Producto en bruto** | dom 29, 23:59 | A `realtime.guide`, `realtime.projector`, `client.http` · B `worker.multilang`, `pipeline.lag` · C `ui.listener.player`, `ui.guide.console` | 3 idiomas, consola y proyector con datos reales (aunque feos) |
| **S3 · Listo para grabar** | lun 30, 13:00 | C `ui.video-ready`, `ui.projector` · A `deploy.translator` · B `fixtures.captions.real`, `bench.latency` | Recorrido del vídeo completo y bonito en producción |
| **S4 · Fin del paralelo** | mar 1, 23:59 | Definición de terminado de los tres planes | Primer `full-tour` en producción en verde |
| **S5 · Congelación** | jue 3, 18:00 | Etiqueta `demo-2026-12-04` | 3 ensayos seguidos OK (INTEGRATION I05) |

### 4.2 Catálogo de claves

| A | B | C |
| --- | --- | --- |
| `api.sessions` (A05) | `worker.api` (B01) | `ui.foundation` (C01) |
| `api.join` (A06) | `worker.livekit` (B02) | `ui.components` (C02) |
| `client.http` (A07) | `pipeline.segmenter` (B03) | `ui.i18n` (C03) |
| `deploy.staging` (A08) | `engine.soniox.stt` o `engine.soniox.stt.parser` sin clave (B04) | `ui.testids`, `ui.listener.join` (C04) |
| `realtime.listener` (A09) | `engine.soniox.tts`, `worker.firstsound` (B05) | `ui.listener.player` (C05) |
| `realtime.guide` (A10) | `worker.multilang` (B06) | `ui.listener.end` (C06) |
| `realtime.projector` (A11) | `pipeline.lag` (B07) | `ui.projector` (C07) |
| `realtime.reconnect` (A12) | `bench.latency` (B08) | `ui.auth` (C08) |
| `api.metrics` (A13) | `report.cost` (B09) | `ui.guide.tours` (C09) |
| `e2e.realtime` (A14) | `worker.rpc` (B10) | `ui.guide.preflight` (C10) |
| `loadtest.30`, `loadtest.cloud` (A15) | `worker.resilience` (B11) | `ui.guide.console` (C11) |
| `deploy.translator` (A16) | `worker.docker` (B12) | `ui.guide.summary` (C12) |
| `demo.tooling` (A17) | `fixtures.captions.real`, `replay.assets` (B13) | `ui.landing` (C13) |
| `security.headers` (A18) | `tts.voice` (B14) | `ui.legal` (C14) |
| | `bench.p95ok` (B15) | `ui.a11y` (C15) |
| | `worker.voices` (B19, extra) | `ui.video-ready` (C16) |

### 4.3 Reacciones a cada señal

- **A `realtime.*` listo** → C no cambia código: repite la revisión visual con `NEXT_PUBLIC_MOCK_REALTIME=0` en local.
- **A `client.http` listo** → C prueba las pantallas del guía con datos reales del *seed*.
- **B `worker.docker` listo** → A despliega el worker real (A16) en lugar del `mock-translator`.
- **B `fixtures.captions.real` listo** → C repasa proyector y reproductor con subtítulos reales; A usa la línea de tiempo real en el *replay*.
- **C `ui.testids` listo** → A quita los `test.fixme` de sus e2e.

---

## 5. Qué hace cada humano, día a día

| Día | Humano 1 (A) | Humano 2 (B) | Humano 3 (C) |
| --- | --- | --- | --- |
| **sáb 28** | Repo y plan de GitHub; lanzar la fase común; crear cuentas de LiveKit, Vercel, Fly.io, Neon | Cuenta de Soniox con saldo; escribir a soporte por la región UE; preparar la grabación | Lista de móviles disponibles (iPhone y Android); buscar sala/proyector para ensayar |
| **dom 29** | Por la mañana: secretos en Vercel, Fly (`fly secrets set`), GitHub Actions; *webhook* de LiveKit; lanzar A. Comprobar **S1** en su móvil | Antes de las 12:00: grabaciones a `fixtures/audio/`; lanzar B; escuchar las muestras de voz (B14) y elegir | Lanzar C (plugin y MCP); revisar las capturas de cada PR de C y comentar en el PR lo que no le guste (C lo recoge en la siguiente ronda) |
| **lun 30** | Revisar `BLOCKERS.md` 3 veces al día; aprobar PRs de contratos | Revisar traducciones en/fr/de de `fixtures/captions/demo-catedral.json` | 13:00 comprobar **S3**; 14:00–17:00 grabar el vídeo en el casco antiguo con el guía y 3 "turistas" (p. ej. estudiantes Erasmus); noche: montar y entregar |
| **mar 1** | Primer `full-tour` en producción (con A) | Primera ronda del banco de retraso con el monólogo real | Primera ronda de `device-checks.md` (INTEGRATION I06) |
| **mié 2** | Aviso antes de la carga contra LiveKit Cloud; valorar subir a Ship | Saldo de Soniox, límites | Ensayo 1 (I05) con 6–10 personas |
| **jue 3** | Congelación a las 18:00 (I08); desactivar auto-merge | Último informe de retraso/coste para el pitch | Ensayos 2 y 3; vídeo de respaldo B3 en USB |
| **vie 4** | T−60/T−30/T−5 del runbook | Router 5G y portátil 2 | Proyector y presentación |

**Revisión de diseño humana (Humano 3):** la CI sube las capturas de cada PR de C como artefacto. Basta con descargarlas, mirarlas en el móvil y comentar en el PR con frases concretas ("el botón de idioma compite con el principal", "el gris del subtítulo anterior se lee mal al sol"). El agente C lo incorpora en la siguiente tarea o en una de arreglo.

---

## 6. Procedimientos

### 6.1 Cambio de contrato

1. El agente abre una rama `contract/NN-…` con **solo** `packages/contracts/**` o `packages/realtime-client/src/api.ts` (+ `docs/DECISIONS.md`), etiqueta `contract-change`, y lo anota en `BLOCKERS.md`.
2. Un humano **distinto** del que supervisa a ese agente lo revisa: ¿es compatible hacia atrás (campo opcional nuevo) o rompe algo? Si rompe, pide que se haga compatible.
3. Aprobar → la CI pasa (`guards` exige la aprobación) → se mezcla sola.
4. Los otros dos agentes, antes de su siguiente PR, ven el PR mezclado (lo consultan con `gh pr list --label contract-change`) y rebasan.

### 6.2 `main` en rojo

- El job de `push` a `main` falla → el autor del último PR mezclado lo arregla en ≤ 30 minutos o lo revierte (`git revert` en un PR). Los demás agentes no mezclan nada nuevo que dependa de lo roto hasta entonces (la CI de sus PRs seguirá pasando si no lo tocan, porque `strict: false`).
- Si nadie lo arregla en 1 hora, el Humano 1 revierte.

### 6.3 Un agente se atasca o se desvía

- Señales: muchos PRs fallando seguidos, entradas repetidas en `BLOCKERS.md`, PRs que tocan cosas fuera de su plan (la guardia los para).
- Acción: el humano lee su sección de `BLOCKERS.md`, resuelve lo que sea suyo (claves, cuentas, decisiones) y responde en el issue `blocker`; si hace falta, reinicia la sesión con el prompt y una línea extra con la decisión tomada.

### 6.4 Control de costes

- Soniox: saldo pequeño (p. ej. 20 $) y `AI_DAILY_BUDGET_USD=20` en el worker; los tests con Soniox real solo se ejecutan a mano (`SONIOX_LIVE_TEST=1`, banco de retraso). Coste orientativo del banco: unos 0,13 $ por ejecución de 3 minutos con 3 idiomas.
- LiveKit: las pruebas de carga de desarrollo van contra LiveKit en Docker; solo una ejecución contra la nube el miércoles.

### 6.5 Recortes

Cada plan tiene su "orden de recorte" en la última sección. Lo que **nunca** se recorta: voz traducida + subtítulos en 3 idiomas, reconexión básica, despliegue HTTPS, proyector, plan B de la demo, banco de retraso con informe de coste.

---

## 7. Comandos útiles para los humanos

```bash
gh pr list --state open                                  # qué está en curso
gh pr list --label contract-change --state open          # contratos pendientes de aprobar
gh issue list --label blocker --state open               # bloqueos
gh run list --branch main --limit 5                      # salud de main
git fetch -q origin && for x in A B C; do echo "== $x"; git show origin/main:docs/plans/status/$x.json | jq -c '{currentTask, done: (.done|length), ready: (.ready|keys)}'; done
pnpm demo:health                                         # desde el miércoles
```
