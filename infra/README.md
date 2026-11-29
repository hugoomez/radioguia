# Infraestructura (dueño: A)

| Pieza | Dónde | Cómo se despliega |
| --- | --- | --- |
| Web (Next.js) | Vercel, región `fra1` | Git: *Production* = `main`; *Preview* por PR |
| Worker de traducción | Fly.io, app `$FLY_APP_TRANSLATOR`, región `cdg` | `.github/workflows/deploy-translator.yml` (`infra/fly/translator.fly.toml`) |
| Salas WebRTC | LiveKit Cloud | — (proyecto creado por un humano) |
| Base de datos | Neon (Postgres), URL *pooled* | `.github/workflows/db-migrate.yml` al cambiar `packages/db/migrations/**` |
| Local | Docker: `infra/docker-compose.yml` | `pnpm infra:up` (LiveKit `--dev` + Postgres) |

Comprobación del despliegue: `APP=<web> WORKER=<worker> bash infra/scripts/check-staging.sh`.
Humo e2e contra producción: `E2E_BASE_URL=https://<web> SEED_DEMO_PASSWORD=… pnpm e2e:staging`.

## Variables por entorno

Lista completa y descripción en `.env.example`. **Ningún valor secreto se versiona.**

| Variable | Local (`.env.local`) | Vercel Production | Vercel Preview | Fly (worker) | GitHub Actions |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` | `http://localhost:3000` | `https://<dominio>` | (por defecto de Vercel) | — | — |
| `DATABASE_URL` | Docker | Neon *pooled* | — (las *previews* no tocan la BD) | — | secreto `DATABASE_URL` (db-migrate) |
| `BETTER_AUTH_SECRET` | cualquiera ≥ 32 | secreto | secreto | — | — |
| `REQUIRE_EMAIL_VERIFICATION` | `false` | `false` | `false` | — | — |
| `NEXT_PUBLIC_MOCK_API` | `1` o `0` | `0` | `1` | — | — |
| `NEXT_PUBLIC_MOCK_REALTIME` | `1` o `0` | `0` | `1` | — | — |
| `LIVEKIT_URL`, `NEXT_PUBLIC_LIVEKIT_URL` | `ws://localhost:7880` | `wss://<proyecto>.livekit.cloud` | — | `LIVEKIT_URL` | — |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `devkey` / `secret` | secreto | — | secreto | — |
| `WORKER_URL` | `http://localhost:8787` | `https://<app>.fly.dev` | — | — | — |
| `WORKER_SHARED_SECRET` | opcional | secreto | — | secreto (el mismo) | — |
| `INTERNAL_CALLBACK_SECRET` | opcional | secreto | — | secreto (el mismo) | — |
| `SONIOX_API_KEY` | — | — | — | secreto | — |
| `STT_ENGINE`, `TTS_PROVIDER` | `mock` | — | — | `soniox` / `soniox` (real) | — |
| `DESIGN_KEY` | opcional | opcional | opcional | — | — |
| `FLY_API_TOKEN` | — | — | — | — | secreto (deploy-translator) |

Variables de repositorio de GitHub (no secretas, *Settings → Variables*): `FLY_APP_TRANSLATOR` (por defecto
`radioguia-translator`) y `TRANSLATOR_IMAGE` (`mock` hasta A16, luego `real`).

## Pasos que hacen los humanos

Están en `docs/plans/BLOCKERS.md` (sección A, entrada A08) con las órdenes exactas.
