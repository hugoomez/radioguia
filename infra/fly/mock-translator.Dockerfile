# Imagen del mock-translator para Fly.io (plan A08). Contexto de build: la raíz del repo.
# Se usa hasta que B marque `worker.docker`; después, apps/translator/Dockerfile (A16).
FROM node:24-bookworm-slim

ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

COPY . .
# Solo el paquete raíz (tsx) y el mock-translator con sus dependencias del workspace.
RUN pnpm install --frozen-lockfile --filter radioguia --filter "@radioguia/mock-translator..."

ENV NODE_ENV=production PORT=8787
EXPOSE 8787
CMD ["./node_modules/.bin/tsx", "tools/mock-translator/src/main.ts"]
