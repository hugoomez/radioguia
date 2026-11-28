# 00 · Fase común (un solo agente, antes que los demás)

> **Quién la ejecuta:** un único agente de Claude Code (el "agente común"), en la máquina del Humano 1, sobre `main` y con PRs propios.
> **Cuándo:** sábado 28/11 de 19:00 a ~01:00. Los agentes A, B y C **no arrancan** hasta que exista la etiqueta `common-done` en `origin`.
> **Fuente de verdad:** `docs/BRIEFING.md`. Este plan añade lo necesario para que tres flujos trabajen en paralelo sin pisarse. Donde este plan y el briefing difieran en **quién es dueño de qué**, manda `docs/plans/ownership.json` (creado en K02).

---

## 0. Reparto definitivo y diferencias con el briefing

El briefing (§0, §5, Anexo A) usaba otras letras. **Desde ahora vale este reparto**, que cumple la petición de tener un flujo de tiempo real/backend, uno de IA y uno de producto:

| Plan | Flujo | Equivale en el briefing a | Añade respecto al briefing |
| --- | --- | --- | --- |
| **A · REALTIME** | Tiempo real, backend e infraestructura | Agente A (Plataforma) | Paquete nuevo `packages/realtime-client` (toda la capa cliente de LiveKit: conexión, suscripción, reconexión, RPC, *wake lock*), `infra/`, `tools/loadtest`, `tools/fake-guide`, despliegue del worker en Fly.io |
| **B · AI-PIPELINE** | Pipeline de IA | Agente C (Tiempo real e IA) | `tools/mock-translator` (después de esta fase), informe de costes |
| **C · PRODUCT-UI** | Producto e interfaz | Agente B (Experiencia) | Ya no escribe hooks de LiveKit: consume los de `packages/realtime-client` |

Por qué así: el briefing ponía los *hooks* de tiempo real del navegador en la carpeta de la interfaz. Si A tiene que hacerse cargo de las reconexiones, necesita ser dueño de esa capa. Un paquete aparte con una API congelada (§K03) separa limpiamente "cómo se conecta" (A) de "cómo se ve" (C).

El agente común añade en K01 un aviso al principio de `docs/BRIEFING.md` que remite a este reparto.

---

## 1. Resultado esperado de la fase común

Al terminar, en `main`:

1. Monorepo pnpm + Turborepo con TypeScript estricto, Biome, Vitest y Playwright, con **todos** los paquetes de §5 del briefing más `packages/realtime-client`, `infra/` y `tools/mock-translator`. Cada paquete compila y tiene al menos un test.
2. `packages/contracts` con §6 del briefing **literal** + las tres ampliaciones de K03 (línea de tiempo de *fixtures*, interfaz `ApiClient`, API pública de `realtime-client`). Congelado con *snapshot* y guardia de CI.
3. Mocks funcionando: API simulada en el navegador, *hooks* de tiempo real simulados con escenarios, `mock-translator` (servicio que imita al worker en LiveKit), `fake-guide`, y `fixtures/captions/demo-catedral.json`.
4. CI en GitHub Actions (lint, typecheck, test, build, e2e, guardias de propiedad y de contratos, `secretlint`) en verde.
5. `main` protegida; auto-merge con *squash*; plantilla de PR; `CODEOWNERS`; script de *merge* de respaldo.
6. Herramientas de diseño instaladas y configuradas (shadcn/ui + registros, Agents UI, Magic UI, `.mcp.json` con Playwright y shadcn, plugin `frontend-design`) y `docs/design/DESIGN-SYSTEM.md` con tokens, tipografía, colores y componentes base, más la página `/design`.
7. `.env.example` completo, `docker-compose.yml` para LiveKit y Postgres locales, `CLAUDE.md`, `docs/plans/BLOCKERS.md`, `docs/plans/status/{A,B,C}.json`, `docs/DECISIONS.md`.
8. Etiqueta `common-done`.

**Lo que la fase común NO hace:** nada de la lógica propia de A, B o C (ni esquema de BD real, ni API real, ni Soniox, ni pantallas finales). Solo esqueletos, contratos, mocks e infraestructura de trabajo.

---

## 2. Prerrequisitos (los prepara el Humano 1 antes de lanzar el agente)

- [ ] Repositorio privado `radioguia` en GitHub, con `docs/BRIEFING.md` y `docs/plans/*` en `main` (primer commit hecho por el humano).
- [ ] Cuenta de GitHub con plan que permita protección de ramas en repos privados (GitHub Pro/Student Pack u organización con Team/Education). Si no, ver K10 "respaldo sin protección".
- [ ] Ajustes del repo activables por el agente con `gh` (no son cuentas nuevas): auto-merge, *squash*, borrar ramas al mezclar.
- [ ] En la máquina: Node 24 LTS, `corepack`, Docker, `gh` autenticado (`gh auth status` en verde) con permisos de administración del repo, Claude Code actualizado.
- [ ] Los otros dos humanos tienen acceso de escritura al repo (necesario para aprobar PRs de contratos).

Si falta algo de esto, el agente lo anota en `docs/plans/BLOCKERS.md` (sección "Común") y continúa con lo que no dependa de ello.

---

## 3. Flujo de git de la fase común

- Trabaja en ramas `common/KNN-nombre` desde `main`; un PR por tarea K01…K12 (prefijo K = común, para no confundirlas con las tareas C del plan de interfaz).
- Hasta que K10 active la protección, mezcla sus propios PRs con `gh pr merge --squash` **después** de ver la CI en verde (`gh pr checks --watch`). A partir de K10, igual que los demás: `gh pr merge --auto --squash`.
- Nunca `git push --force` a `main`. Nunca saltarse la CI.
- Commits con prefijo convencional: `chore:`, `feat:`, `ci:`, `docs:`, `test:`.

---

## 4. Tareas

### K01 · Esqueleto del monorepo

**Qué:** estructura de carpetas, gestor de paquetes, TypeScript estricto, Biome, Vitest y Turborepo.

**Archivos:** `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `tsconfig.base.json` (en `packages/config`), `.gitignore`, `.nvmrc`, `.npmrc`, `vitest.workspace.ts`, `README.md`, `docs/DECISIONS.md`, y en cada paquete/app de abajo: `package.json`, `tsconfig.json`, `src/index.ts`, `test/smoke.test.ts`.

**Estructura a crear** (las de §5 del briefing más las nuevas, marcadas con ★):

```
apps/web  apps/translator
packages/contracts  packages/db  packages/pipeline  packages/i18n  packages/config
packages/realtime-client ★
tools/fake-guide  tools/loadtest  tools/latency  tools/demo-replay  tools/mock-translator ★
infra/ ★ (docker-compose.yml, fly/, scripts/)
fixtures/audio  fixtures/captions  fixtures/glossary  fixtures/demo-replay ★
docs/design ★  docs/plans/status ★  docs/reports ★  scripts/ci ★
```

**Pasos:**
1. `corepack enable && corepack prepare pnpm@latest-11 --activate`; `pnpm init`; fijar `"packageManager"` y `"engines": { "node": ">=24" }`.
2. `pnpm-workspace.yaml` con `apps/*`, `packages/*`, `tools/*`.
3. `packages/config`: `tsconfig.base.json` con `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes: false`, `moduleResolution: "bundler"`, `target: "ES2023"`, `verbatimModuleSyntax: true`; exporta también `biome.json` base.
4. Nombres de paquete: `@radioguia/<carpeta>` (p. ej. `@radioguia/contracts`, `@radioguia/realtime-client`, `@radioguia/mock-translator`). Paquetes internos con `"exports"` apuntando a `src/index.ts` (sin paso de *build* salvo `contracts`, que además genera JSON Schema).
5. `turbo.json` con tareas `build`, `dev` (persistente), `typecheck`, `lint`, `test`, `e2e` y dependencias `^build`.
6. Scripts raíz: los de la tabla de §5 del briefing más `infra:up`, `infra:down`, `smoke:realtime`, `shots`, `merge-when-green`.
7. Añadir al principio de `docs/BRIEFING.md` este aviso (única edición del briefing):
   > **Aviso (28/11):** el reparto de agentes y carpetas de §0, §5 y el Anexo A queda sustituido por `docs/plans/` y `docs/plans/ownership.json`. Letras nuevas: A = Tiempo real/backend/infra, B = Pipeline de IA, C = Producto/UI.

**Comandos:** `pnpm install && pnpm typecheck && pnpm lint && pnpm test`

**Pruebas:** un `smoke.test.ts` por paquete (`expect(true).toBe(true)` no vale: importa el `index.ts` del paquete y comprueba un export).

**Aceptación:** los cuatro comandos terminan en 0; `tree -L 2` coincide con la estructura de arriba.

---

### K02 · Propiedad de carpetas y documentos de coordinación

**Archivos:** `docs/plans/ownership.json`, `.github/CODEOWNERS`, `docs/plans/BLOCKERS.md`, `docs/plans/status/A.json`, `B.json`, `C.json`, `CLAUDE.md` (raíz), `apps/web/CLAUDE.md`, `apps/translator/CLAUDE.md`.

**`docs/plans/ownership.json`** (lo lee la guardia de CI; rutas por prefijo):

```json
{
  "A": [
    "packages/db/", "packages/realtime-client/", "packages/config/",
    "apps/web/src/app/api/", "apps/web/src/server/", "apps/web/src/lib/",
    "apps/web/proxy.ts", "apps/web/next.config.ts", "apps/web/playwright.config.ts",
    "apps/web/e2e/harness/", "apps/web/e2e/specs/realtime/", "apps/web/e2e/specs/integration/",
    "infra/", "tools/loadtest/", "tools/fake-guide/", "scripts/",
    ".github/", "turbo.json", "biome.json", "pnpm-workspace.yaml", "package.json",
    "docs/reports/loadtest/", "docs/plans/status/A.json"
  ],
  "B": [
    "apps/translator/", "packages/pipeline/",
    "tools/latency/", "tools/mock-translator/", "tools/demo-replay/",
    "fixtures/audio/", "fixtures/captions/", "fixtures/glossary/", "fixtures/demo-replay/",
    "docs/reports/latency/", "docs/RUNBOOK-DEMO.md", "docs/plans/status/B.json"
  ],
  "C": [
    "apps/web/src/app/(marketing)/", "apps/web/src/app/(auth)/", "apps/web/src/app/(guide)/",
    "apps/web/src/app/(listener)/", "apps/web/src/app/(projector)/", "apps/web/src/app/(internal)/",
    "apps/web/src/app/layout.tsx", "apps/web/src/app/globals.css", "apps/web/src/app/not-found.tsx",
    "apps/web/src/app/error.tsx", "apps/web/src/app/manifest.ts", "apps/web/src/app/icon.tsx",
    "apps/web/src/components/", "apps/web/src/features/", "apps/web/src/styles/", "apps/web/src/fonts/",
    "apps/web/public/", "apps/web/components.json", "apps/web/e2e/specs/ui/",
    "packages/i18n/", "docs/design/", "docs/plans/status/C.json"
  ],
  "contracts": [
    "packages/contracts/", "packages/realtime-client/src/api.ts"
  ],
  "shared": [
    "pnpm-lock.yaml", "apps/web/package.json", "docs/plans/BLOCKERS.md", "docs/DECISIONS.md"
  ]
}
```

Reglas (las aplica `scripts/ci/ownership-guard.mjs`, K09):
- Si un fichero coincide con una ruta de `contracts` y con la de un flujo (el único caso es `packages/realtime-client/src/api.ts`), manda `contracts`.
- Rama `feat/A-*` solo puede tocar rutas de `A` + `shared`; igual para B y C.
- Cualquier cambio en `contracts` solo es válido en una rama `contract/*` que no toque nada más (salvo `docs/DECISIONS.md` y `pnpm-lock.yaml`), y necesita una aprobación humana.
- Ramas `common/*` (esta fase) e `integ/*` creadas por un humano: sin restricción.
- `apps/web/e2e/__screenshots__/` está en `.gitignore` (las capturas van como artefactos de CI, no al repo).

**`CODEOWNERS`** (para notificar y documentar; solo es obligatorio para contratos, ver K10):

```
# Responsable humano de cada flujo (sustituir por los usuarios reales de GitHub)
*                                   @HUMANO1
/packages/contracts/                @HUMANO1 @HUMANO2 @HUMANO3
/packages/realtime-client/src/api.ts @HUMANO1 @HUMANO2 @HUMANO3
/packages/db/  /packages/realtime-client/  /infra/  /tools/loadtest/  /tools/fake-guide/  @HUMANO1
/apps/web/src/app/api/  /apps/web/src/server/  /apps/web/src/lib/  /.github/            @HUMANO1
/apps/translator/  /packages/pipeline/  /tools/latency/  /tools/mock-translator/       @HUMANO2
/tools/demo-replay/  /fixtures/                                                          @HUMANO2
/apps/web/src/app/(marketing)/ /apps/web/src/app/(guide)/ /apps/web/src/app/(listener)/ @HUMANO3
/apps/web/src/app/(projector)/ /apps/web/src/components/ /apps/web/src/features/        @HUMANO3
/packages/i18n/  /docs/design/                                                           @HUMANO3
```

El agente deja los marcadores `@HUMANO1/2/3` y apunta en BLOCKERS "Común: sustituir usuarios en CODEOWNERS" (los humanos los ponen; el agente no adivina usuarios).

**`docs/plans/BLOCKERS.md`** (plantilla; cada agente escribe solo en su sección para evitar conflictos):

```markdown
# Bloqueos

Formato de cada entrada:
### [AAAA-MM-DD HH:MM] <ID tarea> · <título corto>
- **Qué falta / qué falla:**
- **Qué he intentado:**
- **Qué necesito y de quién:** (humano | A | B | C | contrato)
- **Mientras tanto:** (mock que uso / tarea a la que paso)
- **Estado:** abierto | resuelto (PR #)

## Común
<!-- fin-común -->

## A · REALTIME
<!-- fin-A -->

## B · AI-PIPELINE
<!-- fin-B -->

## C · PRODUCT-UI
<!-- fin-C -->
```

Cada nueva entrada se inserta **justo encima** de su marcador `<!-- fin-X -->`. Además se abre un issue con `gh issue create --label blocker,<flujo>` para que el humano reciba aviso.

**`docs/plans/status/X.json`** (cada agente solo edita el suyo; es la señal de los puntos de sincronización):

```json
{
  "agent": "A",
  "updatedAt": "2026-11-28T23:00:00+01:00",
  "currentTask": null,
  "done": [],
  "ready": {}
}
```

Cuando una capacidad está lista, el agente añade en el **mismo PR** que la termina: `"ready": { "api.sessions": { "task": "A05", "pr": 0 } }` (el número de PR se rellena en un commit posterior si hace falta; lo que cuenta es que la clave aparece en `main`). Catálogo de claves en `README.md` §4. Comprobación desde cualquier agente:

```bash
git fetch -q origin && git show origin/main:docs/plans/status/A.json | jq -r '.ready | keys[]'
```

**`CLAUDE.md` raíz** (resumen; los planes amplían):

```markdown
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
```

**Aceptación:** `node scripts/ci/ownership-guard.mjs --self-test` (K09) pasa con los casos de prueba; los tres `status/*.json` validan con el esquema `AgentStatusSchema` de K03.

---

### K03 · Contratos congelados (`packages/contracts`) y API pública de `realtime-client`

**Qué:** copiar §6.1–§6.7 del briefing **literalmente** y añadir tres ampliaciones necesarias para el trabajo en paralelo. Esto es lo más importante de la fase común: después, cambiar cualquier cosa de aquí exige un PR `contract/*`.

**Archivos:**
- `packages/contracts/src/constants.ts`, `api.ts`, `worker.ts`, `realtime.ts`, `rpc.ts` — literal del briefing §6.1–§6.5.
- `packages/contracts/src/pipeline-types.ts` — literal de §6.7 (tipos, sin lógica).
- `packages/contracts/src/timeline.ts` — **nuevo** (abajo).
- `packages/contracts/src/client.ts` — **nuevo** (abajo).
- `packages/contracts/src/status.ts` — **nuevo**: `AgentStatusSchema` para `docs/plans/status/*.json`:
  `z.object({ agent: z.enum(['A','B','C']), updatedAt: z.iso.datetime({ offset: true }), currentTask: z.string().nullable(), done: z.array(z.string()), ready: z.record(z.string(), z.object({ task: z.string(), pr: z.number().int() })) })`.
- `packages/contracts/src/codec.ts` — `encodeMessage(msg): Uint8Array` y `decodeMessage(bytes): RealtimeMessage | null` (JSON + `RealtimeMessageSchema.safeParse`).
- `packages/contracts/src/index.ts` — reexporta todo.
- `packages/contracts/scripts/build-schemas.ts` — genera `schema/*.json` con `z.toJSONSchema()`.
- `packages/contracts/test/fixtures/valid/*.json`, `invalid/*.json` — al menos 1 válido y 1 inválido por esquema exportado.
- `packages/contracts/test/contracts.test.ts`, `test/schema-snapshot.test.ts`.
- `packages/realtime-client/src/api.ts` — **nuevo** (abajo): tipos públicos de los *hooks*.

**Ampliación 1 — línea de tiempo de *fixtures*** (la usan `mock-translator`, el mock del navegador y el *replay* del plan B2):

```ts
// packages/contracts/src/timeline.ts
import { z } from 'zod';
import { RealtimeMessageSchema } from './realtime';
import { LangSchema } from './constants';

export const TimelineEntrySchema = z.object({
  atMs: z.number().int().nonnegative(),          // desde el inicio de la grabación
  message: RealtimeMessageSchema,                // sessionId y tiempos se reescriben al reproducir
});
export const TimelineSchema = z.object({
  v: z.literal(1),
  name: z.string(),                              // "demo-catedral"
  durationMs: z.number().int().positive(),
  langs: z.array(LangSchema),
  recordedAt: z.iso.datetime(),
  source: z.enum(['handwritten', 'recorded']),
  audio: z.partialRecord(LangSchema, z.string()).default({}), // rutas relativas a fixtures/demo-replay/
  entries: z.array(TimelineEntrySchema),
});
export type Timeline = z.infer<typeof TimelineSchema>;
```

**Ampliación 2 — interfaz del cliente de la API** (A implementa la versión HTTP; la fase común deja la versión mock):

```ts
// packages/contracts/src/client.ts
import type { z } from 'zod';
import type * as Api from './api';
type I<T extends z.ZodTypeAny> = z.input<T>;
type O<T extends z.ZodTypeAny> = z.output<T>;

export interface ApiClient {
  // auth (Better Auth por debajo en la versión HTTP)
  signUp(input: { email: string; password: string; displayName: string; city?: string }): Promise<O<typeof Api.MeSchema>>;
  signIn(input: { email: string; password: string }): Promise<O<typeof Api.MeSchema>>;
  signOut(): Promise<void>;
  me(): Promise<O<typeof Api.MeSchema> | null>;
  updateMe(input: I<typeof Api.MeUpdateSchema>): Promise<O<typeof Api.MeSchema>>;
  // tours
  listTours(): Promise<O<typeof Api.TourSchema>[]>;
  createTour(input: I<typeof Api.TourCreateSchema>): Promise<O<typeof Api.TourSchema>>;
  getTour(tourId: string): Promise<O<typeof Api.TourDetailSchema>>;
  updateTour(tourId: string, input: I<typeof Api.TourUpdateSchema>): Promise<O<typeof Api.TourSchema>>;
  archiveTour(tourId: string): Promise<void>;
  putGlossary(tourId: string, terms: I<typeof Api.GlossaryTermInputSchema>[]): Promise<O<typeof Api.GlossaryTermSchema>[]>;
  cloneDemoTour(): Promise<O<typeof Api.TourSchema>>;
  // sesiones
  createSession(tourId: string, input: I<typeof Api.SessionCreateSchema>): Promise<O<typeof Api.SessionCreatedSchema>>;
  startSession(sessionId: string): Promise<O<typeof Api.SessionStartedSchema>>;
  guideToken(sessionId: string): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  endSession(sessionId: string): Promise<void>;
  sessionSummary(sessionId: string): Promise<O<typeof Api.SessionSummarySchema>>;
  // público
  joinInfo(code: string): Promise<O<typeof Api.JoinInfoSchema>>;
  listenerToken(code: string, input: I<typeof Api.ListenerTokenRequestSchema>): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  projectorToken(sessionId: string, key: string): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  sendFeedback(sessionId: string, input: I<typeof Api.FeedbackCreateSchema>): Promise<void>;
}
/** Error tipado que lanzan todas las implementaciones. */
export class ApiError extends Error {
  constructor(public code: z.infer<typeof Api.ApiErrorCode>, message: string, public status: number, public details?: unknown) { super(message); }
}
```

**Ampliación 3 — API pública de `@radioguia/realtime-client`** (la consume C; la implementa A; la fase común deja el mock funcionando):

```ts
// packages/realtime-client/src/api.ts  — CONGELADO (cambiar = PR contract/*)
import type { Lang, TargetLang, LangStatusSchema, StatusEventSchema,
  SessionSummarySchema, JoinInfoSchema } from '@radioguia/contracts';
import type { z } from 'zod';
type LangStatus = z.infer<typeof LangStatusSchema>;
type StatusEvent = z.infer<typeof StatusEventSchema>;
type SessionSummary = z.infer<typeof SessionSummarySchema>;
type JoinInfo = z.infer<typeof JoinInfoSchema>;

export interface CaptionLine {
  lang: Lang; seq: number; text: string; kind: 'partial' | 'final';
  skipped: boolean; atMs: number; // atMs en reloj LOCAL ya corregido con el offset
}
export interface UiError { code: string; message: string }

/* ---------- Oyente ---------- */
export type ListenerStatus =
  | 'loading' | 'not_found' | 'scheduled' | 'ready' | 'connecting' | 'waiting_guide' | 'live'
  | 'audio_blocked' | 'reconnecting' | 'degraded' | 'captions_only' | 'paused' | 'ended'
  | 'full' | 'unsupported' | 'backgrounded' | 'offline';
export interface ListenerState {
  status: ListenerStatus;
  lang: Lang;
  joinInfo: JoinInfo | null;
  current: CaptionLine | null;      // línea en curso (parcial o último final)
  history: CaptionLine[];           // finales del idioma actual, el más reciente al final, máx. 50
  langStatus: LangStatus | null;    // del idioma actual (null si 'es')
  session: StatusEvent | null;
  lagMs: number | null;
  audio: { playing: boolean; volume: number; originalBackground: boolean; usingOriginal: boolean };
  wakeLock: 'active' | 'unsupported' | 'denied' | 'released';
  reconnectAttempt: number;         // 0 si conectado
  error: UiError | null;
}
export interface ListenerActions {
  start(): Promise<void>;           // llamar DENTRO del gesto del usuario (desbloquea audio + wake lock)
  setLang(lang: Lang): Promise<void>;
  setVolume(v: number): void;       // 0..1
  setOriginalBackground(on: boolean): void;
  pauseLocal(): void;
  resumeLocal(): Promise<void>;     // también sirve para 'audio_blocked' y 'backgrounded'
  flag(reason: 'not_understood' | 'wrong_name'): void;
  leave(): Promise<void>;
}
export interface UseListenerSessionOptions { joinCode: string; initialLang?: Lang }

/* ---------- Guía ---------- */
export type GuideStatus =
  | 'idle' | 'preflight' | 'ready' | 'connecting' | 'live' | 'mic_muted' | 'paused'
  | 'reconnecting' | 'worker_down' | 'ending' | 'ended' | 'error';
export type PreflightCheckId = 'mic_permission' | 'mic_level' | 'livekit' | 'worker' | 'wake_lock';
export interface PreflightCheck { id: PreflightCheckId; state: 'pending' | 'ok' | 'warn' | 'fail'; detail?: string }
export interface GuideState {
  status: GuideStatus;
  checks: PreflightCheck[];
  micLevel: number;                 // 0..1, ~30 Hz
  micMuted: boolean;
  speaking: boolean;
  session: StatusEvent | null;
  sourceCaption: CaptionLine | null; // lo que el sistema entiende en español
  monitoringLang: TargetLang | null;
  elapsedSec: number;
  wakeLock: 'active' | 'unsupported' | 'denied' | 'released';
  error: UiError | null;
}
export interface GuideActions {
  runPreflight(): Promise<void>;    // abre sala (startSession), conecta, comprueba micro y worker
  goLive(): Promise<void>;          // publica guide-mic
  setMuted(muted: boolean): void;
  pause(): void; resume(): void;    // envían ControlCommand
  monitor(lang: TargetLang | null): void;
  end(): Promise<void>;
}
export interface UseGuideBroadcastOptions { sessionId: string }

/* ---------- Proyector ---------- */
export type ProjectorStatus = 'connecting' | 'waiting' | 'live' | 'summary' | 'replay' | 'error';
export interface LaneState { lang: Lang; current: CaptionLine | null; history: CaptionLine[]; status: LangStatus | null; listeners: number }
export interface ProjectorState {
  status: ProjectorStatus;
  tourTitle: string; joinCode: string; joinUrl: string;
  lanes: LaneState[];               // 'es' primero, luego en el orden de targetLangs
  session: StatusEvent | null;
  summary: SessionSummary | null;
  listenersTotal: number;
  error: UiError | null;
}
export interface ProjectorActions { startReplay(): void; stopReplay(): void; showSummary(): void }
export interface UseProjectorFeedOptions { sessionId: string; projectorKey: string }

/* ---------- Mock ---------- */
/** Escenarios que acepta el driver simulado vía ?mock=<escenario>. 'demo' reproduce la línea de tiempo completa. */
export type MockScenario = 'demo' | ListenerStatus | GuideStatus | ProjectorStatus;

/* ---------- Punto de entrada ---------- */
export type DriverKind = 'livekit' | 'mock';
export interface RealtimeProviderProps { driver: DriverKind; mockScenario?: MockScenario; children: unknown }
export declare function useListenerSession(o: UseListenerSessionOptions): { state: ListenerState; actions: ListenerActions };
export declare function useGuideBroadcast(o: UseGuideBroadcastOptions): { state: GuideState; actions: GuideActions };
export declare function useProjectorFeed(o: UseProjectorFeedOptions): { state: ProjectorState; actions: ProjectorActions };
```

(`api.ts` solo declara tipos; las implementaciones viven en `src/mock/*` y, más adelante, `src/livekit/*`. `src/index.ts` exporta `RealtimeProvider` y los tres *hooks* que eligen el driver por la prop `driver`.)

**Pasos:**
1. Copiar los bloques de código del briefing tal cual (los cinco ficheros ya compilan con Zod 4 en modo estricto: verificado).
2. Escribir las ampliaciones.
3. `build-schemas.ts` genera un JSON Schema por esquema exportado en `packages/contracts/schema/`.
4. *Snapshot* de `schema/*.json` con `toMatchFileSnapshot`. Si cambia, el test falla con el mensaje: `Cambio de contrato: necesita rama contract/* y aprobación humana`.
5. Exportar `CONTRACTS_VERSION`.

**Comandos:** `pnpm --filter @radioguia/contracts build && pnpm --filter @radioguia/contracts test`

**Pruebas:** validez/invalidez de cada *fixture*; `encode/decode` ida y vuelta; `decodeMessage` devuelve `null` para basura; *snapshot*.

**Aceptación:** tests en verde; `packages/realtime-client` compila importando `api.ts`; etiqueta git `contracts-v1` creada y subida (`git tag contracts-v1 && git push origin contracts-v1`) tras el merge.

---

### K04 · App web: esqueleto, diseño y herramientas de interfaz

**Qué:** Next.js 16 con todas las rutas como *placeholders*, Tailwind v4, shadcn/ui inicializado con los componentes base, registros Agents UI y Magic UI, fuentes, tokens, tema claro/oscuro, y la página `/design`.

**Archivos principales:** `apps/web/` completo; `apps/web/src/styles/tokens.css`; `apps/web/src/app/layout.tsx`; `apps/web/src/app/globals.css`; `apps/web/components.json`; `apps/web/src/app/(internal)/design/page.tsx`; un `page.tsx` *placeholder* por cada ruta de §2 del briefing:

```
(marketing)/page.tsx                     /
(marketing)/privacidad/page.tsx          /privacidad
(auth)/entrar/page.tsx  (auth)/registro/page.tsx
(guide)/app/page.tsx                     /app
(guide)/app/tours/nuevo/page.tsx  (guide)/app/tours/[tourId]/page.tsx
(guide)/app/tours/[tourId]/emitir/page.tsx
(guide)/app/directo/[sessionId]/page.tsx
(guide)/app/sesiones/[sessionId]/page.tsx
(listener)/l/[code]/page.tsx  (listener)/l/[code]/escuchar/page.tsx
(projector)/p/[sessionId]/page.tsx
(internal)/design/page.tsx               /design (solo si NODE_ENV!=='production' o ?k=DESIGN_KEY)
api/v1/health/route.ts                   GET → { ok: true, version, mock: boolean }
```

Cada *placeholder* muestra el nombre de la pantalla y, si aplica, el estado del *hook* correspondiente en un `<pre>` (para comprobar que los mocks funcionan).

**Pasos:**
1. `pnpm dlx create-next-app@latest apps/web --ts --tailwind --app --src-dir --turbopack --import-alias "@/*" --use-pnpm --skip-install` (comprobar banderas con `--help`; quitar ESLint si se instala: usamos Biome).
2. `cd apps/web && pnpm dlx shadcn@latest init` (estilo por defecto, base Radix, CSS variables). Instalar primitivas de §9.4 del briefing:
   `pnpm dlx shadcn@latest add button card dialog sheet drawer tabs input textarea select switch slider badge tooltip sonner table form skeleton progress toggle-group dropdown-menu label separator avatar`
3. Registros: `pnpm dlx shadcn@latest registry add @agents-ui` y `pnpm dlx shadcn@latest add @agents-ui/agent-audio-visualizer-aura @agents-ui/agent-audio-visualizer-bar`. Magic UI: `pnpm dlx shadcn@latest add @magicui/blur-fade @magicui/number-ticker @magicui/marquee @magicui/animated-beam @magicui/border-beam` (si el espacio de nombres `@magicui` no resuelve, usar la URL del registro que indique su documentación y anotarlo en `docs/DECISIONS.md`).
4. Dependencias de la web que los tres flujos van a necesitar, **todas ahora** para evitar conflictos de *lockfile* después: `livekit-client @livekit/components-react motion lucide-react next-themes qrcode zod better-auth drizzle-orm postgres livekit-server-sdk nanoid @radioguia/contracts@workspace:* @radioguia/realtime-client@workspace:* @radioguia/i18n@workspace:*` y de desarrollo `@playwright/test @testing-library/react @testing-library/user-event jsdom vitest @vitejs/plugin-react @types/qrcode`.
5. Fuentes con `next/font/google`: Instrument Serif, Atkinson Hyperlegible Next, JetBrains Mono (si alguna no está en `next/font/google`, descargarla de Google Fonts a `src/fonts/` y usar `next/font/local`; anotarlo).
6. `tokens.css`: todas las variables de §9.2 del briefing (oscuro por defecto con `[data-theme="dark"]`, claro con `[data-theme="light"]`), mapeadas en `@theme` de Tailwind v4 (`--color-bg`, `--color-signal`, `--color-lang-en`, …), radios, sombras, duraciones y *easing*. Mapear también las variables que espera shadcn (`--background`, `--foreground`, `--primary`, …) a nuestros tokens.
7. `next-themes` con `attribute="data-theme"`, por defecto `system`; `layout.tsx` con las tres fuentes como variables CSS y `<Toaster />` de sonner.
8. Página `/design`: muestra tokens (paletas claro/oscuro lado a lado), escala tipográfica, botones en todos sus estados, los visualizadores de Agents UI y los componentes de Magic UI instalados. Es el banco de pruebas visual de C.
9. `apps/web/src/lib/api-client.ts` (pasará a ser de A): exporta `getApiClient(): ApiClient` que devuelve `MockApiClient` si `NEXT_PUBLIC_MOCK_API=1` y, de momento, también si no (A lo sustituye en A06). `MockApiClient` guarda en memoria (y `localStorage` en el navegador) un usuario demo, el tour de Oviedo con su glosario y una sesión `OVIEDO`; responde con objetos que validan contra los esquemas.

**Comandos:** `pnpm --filter web dev` y abrir `/`, `/design`, `/l/OVIEDO?mock=demo`; `pnpm --filter web build`.

**Pruebas:** `apps/web/src/lib/api-client.test.ts`: cada método de `MockApiClient` devuelve datos que validan con su esquema; `/api/v1/health` responde 200.

**Aceptación:** `pnpm build` en verde; todas las rutas responden 200 en local; `/design` se ve en claro y oscuro (capturas en el PR hechas con Playwright MCP en 390×844 y 1440×900).

---

### K05 · Sistema de diseño documentado (`docs/design/DESIGN-SYSTEM.md`)

**Qué:** un documento vivo que C seguirá y ampliará. Contenido mínimo:

1. **Principios** (de §9.1 del briefing): "Señal sobre piedra", un único motivo gráfico (anillos de señal), legible al sol, una acción principal por pantalla, la lista de prohibidos.
2. **Tokens:** tabla completa de §9.2 con el nombre Tailwind de cada uno (`bg-surface`, `text-muted`, `text-signal`, `bg-lang-en`…), y las reglas de uso ("`--signal` solo para EN DIRECTO y la acción principal").
3. **Tipografía:** las tres familias, escala con nombre (`display-xl 96/100`, `display-l 64/68`, `display-m 40/44`, `title 24/30`, `body 16/24`, `small 14/20`, `caption-mobile 28/36`, `caption-projector 40/52`, `metric 13–64 mono tabular`), pesos y cuándo usar cada una.
4. **Espaciado y retícula:** múltiplos de 4; márgenes móviles 20 px; ancho máximo de lectura 640 px; retícula del proyector 4 columnas con 32 px de separación.
5. **Color de idiomas:** cómo se usa el color de cada idioma (punto en `LangChip`, borde superior del carril del proyector, anillo en `SignalRings`), nunca como fondo de texto.
6. **Movimiento:** la tabla de §9.6 con los valores de Motion (`transition` exactos) y la regla de `prefers-reduced-motion`.
7. **Componentes base:** tabla de §9.4 con nombre, ruta prevista (`src/components/brand/…`), props, estados y la primitiva shadcn de la que parte.
8. **Estados obligatorios** de cualquier pantalla: vacío, cargando (esqueleto, nunca *spinner* a pantalla completa salvo conexión de audio), error recuperable, error fatal, sin conexión.
9. **Accesibilidad:** §9.7 del briefing convertida en lista de comprobación.
10. **Revisión visual:** el protocolo de C (ver plan C §3.0) y la lista §9.8 del briefing.
11. **Tono de los textos:** §9.9 del briefing con 10 ejemplos de frases buenas y malas.

**Aceptación:** el documento existe, enlaza con `/design`, y cada token mencionado existe en `tokens.css` (test `apps/web/src/styles/tokens.test.ts` que parsea el CSS y comprueba la lista).

---

### K06 · Mock de tiempo real en el navegador (`packages/realtime-client`, driver `mock`)

**Qué:** implementación simulada completa de los tres *hooks* de K03, guiada por la línea de tiempo y por escenarios. Con esto C construye **todas** las pantallas y estados sin LiveKit ni Soniox.

**Archivos:** `packages/realtime-client/src/index.ts`, `src/provider.tsx`, `src/mock/timeline-player.ts`, `src/mock/listener.ts`, `src/mock/guide.ts`, `src/mock/projector.ts`, `src/mock/scenarios.ts`, `src/mock/synthetic-audio.ts`, `test/mock.test.ts`.

**Comportamiento:**
- `RealtimeProvider driver="mock"` lee `?mock=<escenario>` (y `?speed=2` para acelerar).
- `mock=demo`: reproduce `fixtures/captions/demo-catedral.json` en bucle: subtítulos parciales y finales por idioma, `status` cada segundo, oyentes que suben de 0 a 11, retraso entre 1,6 y 2,4 s, coste subiendo. Audio: para el idioma elegido, tonos suaves generados con Web Audio (o silencio si `?mute=1`) con la duración de cada segmento, para que el reproductor tenga algo que "sonar".
- Escenarios estáticos: cualquier valor de `ListenerStatus`, `GuideStatus` o `ProjectorStatus` congela el *hook* correspondiente en ese estado con datos de ejemplo verosímiles (p. ej. `mock=reconnecting` muestra 3 subtítulos previos y `reconnectAttempt: 2`; `mock=summary` rellena un `SessionSummary` completo).
- Las acciones funcionan de forma plausible (`setLang` cambia el carril; `start()` pasa de `ready` a `connecting` a `live` en 800 ms; `end()` del guía lleva a `ended`).
- Copia de la línea de tiempo: `packages/realtime-client/src/mock/demo-timeline.ts` se genera desde el JSON en `prebuild` (script) para no depender de rutas fuera del paquete en el navegador.

**Pruebas:** con reloj falso de Vitest: `demo` produce al menos un final por idioma en 10 s simulados; todos los escenarios devuelven estados que pasan una validación de forma (función `assertListenerState` etc.); todos los mensajes emitidos validan con `RealtimeMessageSchema`.

**Aceptación:** `/l/OVIEDO?mock=demo` muestra subtítulos que avanzan en el *placeholder*; `/p/x?mock=live` muestra los 4 carriles en el `<pre>`; tests en verde.

---

### K07 · Línea de tiempo escrita a mano (`fixtures/captions/demo-catedral.json`)

**Qué:** la primera versión (hecha a mano) de los eventos de la demo, que valida con `TimelineSchema`. B la sustituirá por una grabación real (`source: "recorded"`).

**Pasos:**
1. Dividir el texto de §10.5 del briefing en 9–11 segmentos en español con tiempos realistas (≈ 150 palabras/min; el total ≈ 45 s).
2. Escribir la traducción de cada segmento a inglés, francés y alemán respetando el glosario de §8.3 (p. ej. "Cross of the Angels", "Croix des Anges", "Engelskreuz"; "Holy Chamber", "Chambre sainte", "Heilige Kammer").
3. Para cada segmento e idioma: 2–4 `caption` `partial` crecientes y 1 `final` con `audio` (`plannedStartMs` = fin del segmento en español + 1 700–2 300 ms; `durationMs` según longitud; `speed` 1,0–1,1).
4. `status` cada 1 000 ms con oyentes crecientes, `lagMs` coherente, `costUsd` acumulado según `PRICING`, estado `live` y un `ended` final.
5. Script `pnpm --filter @radioguia/contracts validate:fixture fixtures/captions/demo-catedral.json`.

**Aceptación:** el fichero valida; el texto en los cuatro idiomas es correcto (lo revisa un humano en el PR de B más tarde; aquí basta con que sea gramatical).

---

### K08 · Servicios de simulación en Node: `mock-translator` y `fake-guide`, y entorno local

**Qué:** con LiveKit local (Docker), un "falso pipeline de IA" que se comporta como el worker real y un "falso guía" que publica audio grabado. Así A prueba salas, tokens, reconexión y carga sin B, y B prueba su worker sin la web.

**Archivos:**
- `infra/docker-compose.yml`: `livekit/livekit-server` en modo `--dev` (puertos 7880, 7881, 7882/udp; claves `devkey`/`secret`) y `postgres:17` (puerto 5432, usuario/clave `radioguia`/`radioguia`, BD `radioguia`).
- `tools/mock-translator/src/index.ts` (Fastify + `@livekit/rtc-node`):
  - Implementa **exactamente** la API interna de §6.3 (`/healthz`, `/metrics` mínimo, `/v1/sessions/:id/start|stop|stats|prewarm`) con la misma autenticación Bearer y validación con `StartSessionRequestSchema`.
  - Al `start`: se une a la sala con el token recibido como `translator`, publica una pista `tr-{lang}` por idioma con `AudioSource(48000, 1)` y reproduce la línea de tiempo reescribiendo `sessionId` y tiempos al reloj actual; el audio de cada final es un tono con envolvente suave de la duración indicada (o el WAV de `fixtures/demo-replay/<lang>.wav` si existe).
  - Cuenta oyentes por atributo `lang` y los refleja en `status`. Responde a las RPC `rg.captions.backfill` y `rg.ping`. Acepta `ControlCommand` (`pause` congela la reproducción).
  - Si el guía publica `guide-mic`, se suscribe (para que A pueda medir que la pista llega) pero no la procesa.
  - Envía `MetricsBatch` y `WorkerSummary` sintéticos al `callback` (si responde error, lo ignora).
- `tools/fake-guide/src/index.ts`: CLI `pnpm fake-guide -- --url ws://localhost:7880 --token <t> | --api http://localhost:3000 --session <id> --wav <ruta> [--loop]`; publica el WAV como `guide-mic` en tiempo real (tramas de 10 ms, `AudioSource(16000|48000, 1)` según el WAV).
- `fixtures/audio/synthetic-voice-60s.wav`: generado por `tools/fake-guide/scripts/make-synthetic.ts` (ráfagas tipo sílaba de 120–250 ms con ruido rosa filtrado y pausas, 16 kHz mono). **No es habla real**: sirve para probar transporte, no STT. Los WAV reales los graban los humanos (ver README).
- `scripts/smoke-realtime.ts` (raíz, `pnpm smoke:realtime`): levanta (si no lo están) Docker y `mock-translator`, crea una sala con `RoomServiceClient`, llama a `start` del mock, conecta un oyente `rtc-node` con `lang=en`, y comprueba que en 10 s llegan ≥ 1 `caption` final en inglés y tramas de audio en `tr-en`. Sale con 0 o 1.

**Comandos:** `pnpm infra:up && pnpm --filter @radioguia/mock-translator dev & pnpm smoke:realtime`

**Pruebas:** `tools/mock-translator/test/api.test.ts` (auth, idempotencia de `start`, validación); el *smoke* corre en CI (K09).

**Aceptación:** `pnpm smoke:realtime` termina en 0 en local y en CI.

---

### K09 · Integración continua (GitHub Actions) y guardias

**Archivos:** `.github/workflows/ci.yml`, `scripts/ci/ownership-guard.mjs`, `scripts/ci/contract-guard.mjs`, `.secretlintrc.json`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/blocker.md`, `.github/ISSUE_TEMPLATE/bug.md`.

**`ci.yml`** (en `pull_request` a `main`, `pull_request_review` y `push` a `main`; `concurrency` por rama con cancelación):

| Job | Pasos | Tiempo objetivo |
| --- | --- | --- |
| `guards` | `ownership-guard.mjs` (rama + ficheros cambiados vs `origin/main`), `contract-guard.mjs` (si toca contratos: rama `contract/*`, solo ficheros de contratos, y `reviewDecision == APPROVED` consultado con `gh pr view --json reviewDecision` usando `GITHUB_TOKEN`), `secretlint "**/*"` | < 1 min |
| `quality` | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` | < 3 min |
| `test` | `pnpm test` (Vitest de todos los paquetes) con servicio Postgres 17 | < 4 min |
| `build` | `pnpm build` | < 4 min |
| `e2e` | Docker LiveKit `--dev` (con `docker run -d` en un paso, porque los *services* no admiten argumentos), Postgres como *service*, `mock-translator` en segundo plano, `pnpm smoke:realtime`, `pnpm --filter web build && pnpm --filter web start &`, `pnpm e2e` (Playwright con proyectos `guide`, `listener-ios`, `listener-android`, `projector` de §12.4 del briefing, en modo mock de motores); sube el informe de Playwright y las capturas como artefactos | < 12 min |

Caché: pnpm *store* y navegadores de Playwright (`~/.cache/ms-playwright`). Variables de CI (no secretas): `LIVEKIT_URL=ws://localhost:7880`, `LIVEKIT_API_KEY=devkey`, `LIVEKIT_API_SECRET=secret`, `DATABASE_URL=postgres://radioguia:radioguia@localhost:5432/radioguia`, `WORKER_URL=http://localhost:8787`, `WORKER_SHARED_SECRET=ci-worker-secret-not-real`, `INTERNAL_CALLBACK_SECRET=ci-callback-secret-not-real`, `BETTER_AUTH_SECRET=ci-auth-secret-0123456789abcdef0123`, `STT_ENGINE=mock`, `TTS_PROVIDER=mock`.

E2E iniciales (los amplían A y C): `apps/web/e2e/specs/smoke.spec.ts` abre `/`, `/design`, `/l/OVIEDO?mock=demo` y `/p/x?mock=live` sin errores de consola.

**Guardia de propiedad** (`ownership-guard.mjs`): lee `docs/plans/ownership.json`; obtiene la rama (`GITHUB_HEAD_REF`) y los ficheros cambiados; aplica las reglas de K02; imprime qué fichero viola qué regla. `--self-test` ejecuta 10 casos (feat/A tocando A ✓, feat/A tocando C ✗, contract/* con solo contratos ✓, contract/* con otro fichero ✗, shared ✓, etc.).

**Plantilla de PR:**

```markdown
## Tarea
<!-- ID del plan, p. ej. A05 · Sesiones y tokens -->
## Qué cambia
## Cómo se ha probado
- [ ] pnpm typecheck && pnpm lint && pnpm test
- [ ] pruebas nuevas: ...
- [ ] (UI) capturas móvil/escritorio, claro/oscuro, y crítica de diseño (plan C §3.0)
## Criterios de aceptación de la tarea
- [ ] ...
## Sincronización
<!-- claves añadidas a docs/plans/status/X.json, o "ninguna" -->
## Riesgos / notas
```

**Aceptación:** un PR de prueba de la fase común pasa todos los jobs; un PR de prueba desde `feat/A-test` que toca `apps/web/src/components/` falla en `guards` con un mensaje claro (cerrarlo sin mezclar).

---

### K10 · Protección de `main`, auto-merge y respaldo

**Pasos (con `gh`, como administrador del repo):**

1. Ajustes del repo:
   ```bash
   gh repo edit --enable-auto-merge --enable-squash-merge --enable-merge-commit=false \
     --enable-rebase-merge=false --delete-branch-on-merge
   ```
2. Protección de `main` (comprobaciones obligatorias = los 5 jobs; sin aprobación obligatoria general para que el auto-merge sea autónomo; historial lineal; sin *force push*; sin borrado):
   ```bash
   gh api -X PUT repos/{owner}/{repo}/branches/main/protection --input - <<'JSON'
   {
     "required_status_checks": { "strict": false,
       "contexts": ["guards", "quality", "test", "build", "e2e"] },
     "enforce_admins": true,
     "required_pull_request_reviews": { "required_approving_review_count": 0,
       "dismiss_stale_reviews": true, "require_code_owner_reviews": false },
     "restrictions": null,
     "required_linear_history": true,
     "allow_force_pushes": false,
     "allow_deletions": false,
     "required_conversation_resolution": false
   }
   JSON
   ```
   - `strict: false` a propósito: con tres agentes mezclando en paralelo, exigir ramas al día provoca rebases en cadena. El riesgo de romper `main` es bajo porque las carpetas no se solapan, y el job de `push` a `main` lo detecta (regla en README §6: quien rompe `main`, lo arregla o revierte).
   - La aprobación humana de los contratos la impone el job `guards` (que no pasa sin `APPROVED`), no la regla de CODEOWNERS.
3. Etiquetas: `gh label create` para `contract-change`, `blocker`, `A`, `B`, `C`, `demo-critical`, `extra`, `integration`, `bug`.
4. **Respaldo sin protección** (si el plan de GitHub no la permite en privado y por tanto tampoco el auto-merge): crear `scripts/merge-when-green.sh <pr>` que hace `gh pr checks <pr> --watch --fail-fast` y, si todo pasa, `gh pr merge <pr> --squash --delete-branch`; los planes indican usarlo si `gh pr merge --auto` responde que el auto-merge no está disponible. Anotar en BLOCKERS "Común: sin protección de ramas" para que los humanos decidan (pasar a una organización con GitHub Education/Team).

**Aceptación:** `gh api repos/{owner}/{repo}/branches/main/protection` devuelve la configuración; un PR de prueba con `gh pr merge --auto --squash` se mezcla solo al pasar la CI.

---

### K11 · Entorno de agentes: `.env.example`, `.mcp.json`, ajustes de Claude Code

**Archivos:** `.env.example`, `apps/web/.env.example`, `apps/translator/.env.example`, `.mcp.json`, `.claude/settings.json`.

1. **`.env.example`**: todas las variables de §13.2 del briefing, vacías o con valores locales no secretos (`LIVEKIT_URL=ws://localhost:7880`, `LIVEKIT_API_KEY=devkey`, `LIVEKIT_API_SECRET=secret`, `DATABASE_URL=postgres://radioguia:radioguia@localhost:5432/radioguia`), más `NEXT_PUBLIC_MOCK_API`, `DESIGN_KEY`, `FLY_APP_TRANSLATOR`, `DEMO_JOIN_CODE=OVIEDO`. Comentario encima de cada una con quién la rellena y dónde (Vercel, Fly, local). `.gitignore` incluye `.env`, `.env.*` excepto `*.example`.
2. **`.mcp.json`** (MCP del proyecto, versionado):
   ```json
   {
     "mcpServers": {
       "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] },
       "playwright-mobile": { "command": "npx", "args": ["@playwright/mcp@latest", "--device", "iPhone 15"] },
       "shadcn": { "command": "npx", "args": ["shadcn@latest", "mcp"] }
     }
   }
   ```
   (Comprobar la invocación del MCP de shadcn con `pnpm dlx shadcn@latest mcp --help`; si difiere, usar la que indique y anotarlo.)
3. **Plugin `frontend-design`**: añadir a `.claude/settings.json` el marketplace oficial y el plugin habilitado si la versión de Claude Code lo admite en la configuración del proyecto; en cualquier caso, documentar en el README que cada humano ejecuta una vez `/plugin install frontend-design@claude-plugins-official` en la sesión del agente C.
4. **`.claude/settings.json`** con permisos para trabajar de forma autónoma pero segura:
   - `allow`: `Bash(pnpm *)`, `Bash(npx *)`, `Bash(node *)`, `Bash(git *)` excepto lo prohibido abajo, `Bash(gh pr *)`, `Bash(gh issue *)`, `Bash(gh run *)`, `Bash(gh label list)`, `Bash(docker compose *)`, `Bash(docker run *)`, `Bash(curl http://localhost*)`, `Bash(jq *)`, `Bash(fly logs*)`, `Bash(fly status*)`, herramientas MCP de Playwright y shadcn.
   - `deny`: `Bash(git push --force*)`, `Bash(git push -f*)`, `Bash(git push origin main*)`, `Bash(gh repo delete*)`, `Bash(gh api -X DELETE*)`, `Bash(fly apps destroy*)`, `Bash(fly secrets set*)` (los secretos los pone un humano), `Read(./.env)`, `Read(./**/.env.local)`.
   - No usar `--dangerously-skip-permissions` fuera de un contenedor aislado.

**Aceptación:** `secretlint` en verde; `claude mcp list` en el repo muestra `playwright`, `playwright-mobile` y `shadcn`.

---

### K12 · Verificación final y etiqueta `common-done`

1. `pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm infra:up && pnpm smoke:realtime && pnpm e2e` en local, todo en 0.
2. CI de `main` en verde.
3. Capturas de `/design` (claro/oscuro, 390×844 y 1440×900) adjuntas al último PR.
4. `docs/plans/status/{A,B,C}.json` vacíos y válidos; `BLOCKERS.md` con la sección "Común" actualizada (lo que quede pendiente para humanos, p. ej. CODEOWNERS).
5. `git tag common-done && git push origin common-done`.
6. Mensaje final al humano con: estado de cada punto de §1, bloqueos abiertos, y el comando para lanzar a los tres agentes (README §3).

---

## 5. Definición de terminado de la fase común

- [ ] Los 8 puntos de §1 cumplidos.
- [ ] `pnpm smoke:realtime` en verde en CI: un oyente simulado recibe subtítulos y audio de `mock-translator` a través de LiveKit local.
- [ ] `/l/OVIEDO?mock=demo`, `/app/directo/x?mock=live` y `/p/x?mock=live` muestran datos que avanzan.
- [ ] Un PR de prueba con `gh pr merge --auto --squash` se mezcla solo; uno que viola la propiedad de carpetas falla.
- [ ] Etiquetas `contracts-v1` y `common-done` en `origin`.

## 6. Si el agente común se atasca

Mismas reglas que los demás (plan A §7): máximo 45 minutos o dos enfoques fallidos por problema; entonces entrada en `BLOCKERS.md` (sección Común) y siguiente tarea. **Prioridad si falta tiempo:** K01, K02, K03, K04 (sin Magic UI), K06, K09, K10 y K12 son imprescindibles para lanzar a los otros; K05, K07, K08 y K11 pueden terminarlos luego sus dueños (K05 → C, K07 y K08 `mock-translator` → B, K08 `fake-guide`/compose → A, K11 → A), anotándolo en BLOCKERS y en el README del repo.
