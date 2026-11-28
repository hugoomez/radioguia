# Radioguía

Radioguía convierte el móvil del guía y los de los turistas en un sistema de radioguías con traducción simultánea por IA, en el navegador y sin instalar nada. Detalle completo en [`docs/BRIEFING.md`](docs/BRIEFING.md).

## 1. Requisitos

- Node.js 24 LTS (`.nvmrc`), `corepack enable` (usa el pnpm fijado en `packageManager`).
- Docker (LiveKit y Postgres locales).
- `gh` autenticado (flujo de PRs).

## 2. Arrancar en local

```bash
corepack enable
pnpm install
pnpm infra:up            # LiveKit --dev y Postgres 17 en Docker (si el 5432 está ocupado: POSTGRES_PORT=5433 pnpm infra:up)
pnpm dev                 # web en :3000, worker en :8787
pnpm dev:mock            # web sin LiveKit ni API (NEXT_PUBLIC_MOCK_REALTIME=1)
```

Copia `.env.example` a `.env.local` (no se versiona) y rellena solo lo que necesites; sin claves, todo funciona en modo simulado.

| Script | Qué hace |
| --- | --- |
| `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` | En todos los paquetes (turbo; `lint` con Biome desde la raíz) |
| `pnpm e2e` | Playwright en `apps/web` |
| `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed` | Drizzle en `packages/db` |
| `pnpm infra:up`, `pnpm infra:down` | Servicios locales en Docker |
| `pnpm smoke:realtime` | Comprueba de punta a punta LiveKit local + `mock-translator` |
| `pnpm fake-guide`, `pnpm loadtest`, `pnpm latency` | Herramientas de prueba (ver `docs/BRIEFING.md` §5 y §12) |
| `pnpm shots` | Capturas de pantalla de la web |
| `pnpm merge-when-green <pr>` | Respaldo de auto-merge (`scripts/merge-when-green.sh`) |

## 3. Cómo trabajan los agentes

- Planes y reparto: [`docs/plans/README.md`](docs/plans/README.md) (§3 lanzamiento, §4 puntos de sincronización y catálogo de claves, §6 procedimientos).
- Propiedad de carpetas: [`docs/plans/ownership.json`](docs/plans/ownership.json), comprobada por la CI.
- Bloqueos: [`docs/plans/BLOCKERS.md`](docs/plans/BLOCKERS.md). Decisiones: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## 4. Estructura

```
apps/web               Next.js 16: landing, guía, oyente, proyector y API
apps/translator        Worker traductor (Fastify + @livekit/rtc-node)
packages/contracts     Contratos congelados (Zod 4)
packages/db            Esquema Drizzle, migraciones y seed
packages/pipeline      Lógica pura del pipeline de IA
packages/i18n          Textos del oyente en 6 idiomas
packages/realtime-client  Hooks de tiempo real (LiveKit y mock)
packages/config        tsconfig base y Biome compartidos
tools/*                fake-guide, loadtest, latency, demo-replay, mock-translator
infra/                 docker-compose, Fly.io, scripts
fixtures/              audio, subtítulos, glosario, replay
```

## 5. Entorno de los agentes (Claude Code)

- `.claude/settings.json` (versionado): permisos para trabajar de forma autónoma y segura (prohíbe *force push*, *push* a `main`, borrar el repo, `fly secrets set` y leer `.env`), servidores MCP del proyecto aprobados y el plugin `frontend-design` habilitado desde el *marketplace* oficial.
- `.mcp.json`: `playwright`, `playwright-mobile` (iPhone 15) y `shadcn` (sobre `apps/web`). Compruébalo con `claude mcp list`.
- Si tu versión de Claude Code no instala el plugin desde la configuración del proyecto, ejecuta una vez en la sesión del agente C: `/plugin install frontend-design@claude-plugins-official` y luego `/reload-plugins`.
- No uses `--dangerously-skip-permissions` fuera de un contenedor aislado.
- Variables: `.env.example` (raíz, con quién rellena cada una y dónde), `apps/web/.env.example` y `apps/translator/.env.example`. Los `.env*` reales no se versionan.

## 6. Estado de la fase común (etiqueta `common-done`)

Terminada el 28/11/2026: K01–K12 mezclados por PR (#1–#9, #15, #16 y el de K12) con la CI en verde. `main` protegida con auto-merge.
Pendientes humanos en [`docs/plans/BLOCKERS.md`](docs/plans/BLOCKERS.md) (sección Común) e issues con la etiqueta `blocker`.

**Lanzar a los tres agentes** (docs/plans/README.md §3.2), cada humano en su máquina:

```bash
git clone https://github.com/hugoomez/radioguia.git radioguia && cd radioguia
git fetch --tags && git rev-parse common-done            # debe existir
git worktree add ../radioguia-X origin/main -b feat/X-00-setup   # X = A, B o C
cd ../radioguia-X && pnpm install && pnpm infra:up
claude --permission-mode acceptEdits
```

y el prompt de docs/plans/README.md §3.2 cambiando la letra y el plan.
