# syntax=docker/dockerfile:1
# Worker traductor (plan B §B12). Contexto de build: la RAÍZ del repo (como lo despliega A16):
#   flyctl deploy . --config infra/fly/translator.fly.toml --dockerfile apps/translator/Dockerfile
#   docker build -f apps/translator/Dockerfile -t radioguia-translator .
# Los paquetes del workspace se exportan en TypeScript: en ejecución se usa `tsx` (dependencia del worker).

# ---------- 1. Dependencias y copia de producción ----------
FROM node:24-bookworm-slim AS build
ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY . .
# Solo el worker y lo que necesita del workspace. En Linux, pnpm baja el binario de rtc-node para linux-x64-gnu
# (@livekit/rtc-ffi-bindings-linux-x64-gnu, dependencia opcional por plataforma).
RUN pnpm install --frozen-lockfile --filter "@radioguia/translator..."
# Copia autocontenida con las dependencias de producción (los paquetes del workspace incluidos). `--legacy`:
# pnpm 10+ exige `inject-workspace-packages` para `deploy`, y pnpm-workspace.yaml es de A (no se cambia por esto).
RUN pnpm --filter @radioguia/translator deploy --prod --legacy /out \
 && test -f /out/src/main.ts \
 && ls /out/node_modules/@livekit/ | grep -q rtc-node

# ---------- 2. Imagen final ----------
FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0
# Certificados raíz del sistema: rtc-node (Rust) los busca en el SO para el TLS con LiveKit Cloud. Sin ellos, cada
# sesión falla al conectar con "no native root CA certificates found" (la imagen slim no los trae).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Usuario sin privilegios (el de la imagen oficial de Node).
USER node
EXPOSE 8787
# Fly.io tiene su propio health check (infra/fly/translator.fly.toml); este sirve para `docker run` y para CI.
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# Node recibe SIGTERM directamente (sin shell): src/main.ts termina las sesiones, envía resúmenes y sale.
CMD ["node", "--import", "tsx", "src/main.ts"]
