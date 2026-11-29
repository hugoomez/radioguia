# Worker traductor (`@radioguia/translator`)

Convierte la voz del guía (`guide-mic`) en subtítulos y voz traducida (`tr-{lang}`) en la sala de LiveKit de cada sesión. Diseño: `docs/BRIEFING.md` §3, §6.3–§6.7 y §8; plan: `docs/plans/B-AI-PIPELINE.md`.

## En local

```bash
pnpm infra:up                                        # LiveKit --dev en Docker
pnpm --filter @radioguia/translator dev              # puerto 8787, motores mock sin clave de Soniox
pnpm --filter @radioguia/translator dev:start -- --langs en,fr,de   # crea sala + sesión sin la web
pnpm fake-guide -- --session <id>                    # el "guía"
pnpm --filter @radioguia/latency listen -- --session <id> --listen en   # escuchar tr-en
```

## Variables (BRIEFING §13.2)

Se validan al arrancar (`src/config.ts`). Si falta algo, el proceso sale con un mensaje que dice qué y por qué.

| Variable | Obligatoria | Por defecto | Notas |
| --- | --- | --- | --- |
| `WORKER_SHARED_SECRET` | **en producción** | `dev-worker-secret-not-real` fuera de producción | Bearer de la web → worker (≥ 16 caracteres). Secreto. |
| `SONIOX_API_KEY` | para Soniox | — | Sin ella, `STT_ENGINE` y `TTS_PROVIDER` pasan a `mock`. Secreto. |
| `STT_ENGINE` | no | `soniox-cascade` con clave, `mock` sin ella | `soniox-cascade` \| `mock` (`gemini-live` es B18) |
| `TTS_PROVIDER` | no | `soniox` con clave, `mock` sin ella | `soniox` \| `mock` (`cartesia` es B17) |
| `SONIOX_WS_URL` / `SONIOX_TTS_WS_URL` | no | endpoints globales | `…eu.soniox.com…` si se concede la UE |
| `SONIOX_STT_MODEL` / `SONIOX_TTS_MODEL` | no | `stt-rt-v6` / `tts-rt-v2` | |
| `DEFAULT_TTS_VOICE` | no | `Adrian` | La eligen los humanos (B14) |
| `UPLINK_MS` | no | `120` | Trayecto guía → SFU → worker (§8.2) |
| `AI_DAILY_BUDGET_USD` | no | `20` | Freno diario: después, sesiones nuevas en `captionsOnly` (0 = sin freno) |
| `PORT` / `HOST` | no | `8787` / `0.0.0.0` | |
| `LOG_LEVEL` | no | `info` | |
| `SONIOX_RECORD` | no | — | `1` graba las respuestas de Soniox en `test/fixtures/soniox/recorded` (solo en local) |

Las credenciales de LiveKit no las necesita el worker: el token del rol `translator` llega en cada `POST /v1/sessions/:id/start`. `INTERNAL_CALLBACK_SECRET` tampoco: el token del *callback* llega en el mismo `start`.

## Imagen Docker

`apps/translator/Dockerfile` (multietapa, `node:24-bookworm-slim`). El contexto de *build* es **la raíz del repo**:

```bash
pnpm --filter @radioguia/translator docker:build        # = docker build -f apps/translator/Dockerfile -t radioguia-translator:local .
docker run --rm -p 8787:8787 -e STT_ENGINE=mock -e TTS_PROVIDER=mock radioguia-translator:local
curl localhost:8787/healthz
```

- Etapa 1: `pnpm install --filter "@radioguia/translator..."` y `pnpm deploy --prod --legacy`. `--legacy` porque pnpm 10+ pide `inject-workspace-packages` y `pnpm-workspace.yaml` es de A. Incluye el binario de rtc-node para `linux-x64-gnu`.
- Etapa 2: solo la copia de producción, usuario `node` (no root) y `HEALTHCHECK` a `/healthz`. Se ejecuta con `node --import tsx src/main.ts`, porque los paquetes del workspace se exportan en TypeScript.
- `Dockerfile.dockerignore` (junto al Dockerfile, lo usa BuildKit) deja fuera la web, los audios y `node_modules`.
- **`SIGTERM`**: termina las sesiones (vacía colas ≤ 4 s, envía resúmenes) y sale. Medido: 5,8 s con una sesión en directo y 0,3 s sin sesiones, por debajo del `kill_timeout = 15` del `fly.toml`.
- Probado en local (29/11): imagen de 411 MB; sano a los 6 s. Con una sesión real contra el LiveKit de Docker llegaron subtítulos y voz por `tr-en`, así que rtc-node funciona dentro del contenedor. Para eso el contenedor comparte la red del de LiveKit (`--network container:radioguia-livekit-1`): `livekit --dev --node-ip 127.0.0.1` anuncia sus candidatos ICE en 127.0.0.1. En Fly.io no pasa, porque se conecta a LiveKit Cloud.

## Despliegue en Fly.io (lo hace A, A16)

`.github/workflows/deploy-translator.yml` con `image=real` y `infra/fly/translator.fly.toml`:

```bash
flyctl deploy . --config infra/fly/translator.fly.toml --dockerfile apps/translator/Dockerfile --app radioguia-translator --remote-only
```

Secretos (con `fly secrets set`, los pone un humano): `WORKER_SHARED_SECRET` y `SONIOX_API_KEY`. El `fly.toml` ya fija `PORT=8787`, `NODE_ENV=production`, el *health check* a `/healthz` y `kill_signal = "SIGTERM"`.
