# apps/web — instrucciones para agentes

Next.js 16 (App Router), React 19, Tailwind v4, shadcn/ui. Comparten carpeta A y C; la propiedad exacta está en docs/plans/ownership.json.

- **A** (tiempo real/backend): `src/app/api/`, `src/server/`, `src/lib/` (incluido `api-client.ts`), `proxy.ts`, `next.config.ts`, `playwright.config.ts`, `e2e/harness/`, `e2e/specs/{realtime,integration}/`.
- **C** (producto/UI): los grupos de rutas `src/app/(marketing|auth|guide|listener|projector|internal)/`, `layout.tsx`, `globals.css`, `src/components/`, `src/features/`, `src/styles/`, `src/fonts/`, `public/`, `components.json`, `e2e/specs/ui/`.
- `package.json` es compartido: añade dependencias solo si de verdad hacen falta y en un PR pequeño.

Reglas:
- Los datos llegan **solo** por `getApiClient()` (`src/lib/api-client.ts`, interfaz `ApiClient` de `@radioguia/contracts`) y por los *hooks* de `@radioguia/realtime-client`. C no habla con LiveKit ni con la API a mano.
- Modo simulado: `NEXT_PUBLIC_MOCK_API=1` (API en memoria) y `?mock=<escenario>` (tiempo real simulado; `demo` reproduce la línea de tiempo completa).
- Tokens de diseño en `src/styles/tokens.css`; sistema de diseño en `docs/design/DESIGN-SYSTEM.md`; banco visual en `/design`.
- Todo texto visible en español de España (guía) o en el idioma del oyente (`@radioguia/i18n`). Nada de relleno.
- Capturas de UI con Playwright MCP (iPhone 15, Pixel 7, 1920×1080; claro y oscuro). `e2e/__screenshots__/` no se versiona.
- **Next 16.4 cambia APIs**: lee `AGENTS.md` (lo regenera `next dev`) y la documentación incluida en `node_modules/next/dist/docs/` antes de usar una API de Next. `cacheComponents` está activo: lo que lea `params`, `searchParams`, cookies o datos dinámicos va dentro de `<Suspense>`.
- shadcn: `components.json` coloca primitivas en `src/components/ui/`, *hooks* en `src/components/hooks/` y `cn` en `src/lib/utils.ts`. Los componentes de Agents UI viven en `src/components/agents-ui/` (moverlos ahí tras `shadcn add @agents-ui/...` y corregir sus imports).
