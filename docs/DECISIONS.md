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
