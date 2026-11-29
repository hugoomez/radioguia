# LiveKit autoalojado de respaldo (A20, EXTRA)

Plan alternativo **documentado, no activo**. Solo tiene sentido si LiveKit Cloud fallara antes de la demo. Activarlo
lo deciden los humanos: implica una IP v4 dedicada en Fly.io (tiene coste) y una máquina `performance-2x`.

## Pasos (humano)

1. `fly apps create radioguia-livekit`
2. `fly ips allocate-v4 -a radioguia-livekit` (UDP necesita IP dedicada).
3. Elegir clave y secreto: `fly secrets set -a radioguia-livekit LIVEKIT_KEYS="<key>: <secret>"`.
4. Cambiar `REEMPLAZAR-WEB` en `infra/livekit/livekit.yaml` por el dominio de la web (PR `integ/*` o de A).
5. `flyctl deploy . --config infra/livekit/livekit.fly.toml --remote-only`
6. En Vercel y en el worker (`fly secrets set -a radioguia-translator`): `LIVEKIT_URL=wss://radioguia-livekit.fly.dev`,
   `NEXT_PUBLIC_LIVEKIT_URL` igual, `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` los del paso 3. Redesplegar la web
   (la CSP de A18 añade sola la URL configurada a `connect-src`).
7. Comprobar con `pnpm demo:health` y un móvil con datos.

## Límites conocidos

- Sin TURN/TLS en 443, algunas redes móviles o wifis que bloquean UDP y el puerto 7881 no conectarán. Para la demo
  (router 5G propio) no debería afectar.
- Una sola máquina: si se reinicia, todas las salas se cortan (los clientes reconectan solos, A12).

Volver a LiveKit Cloud = deshacer el paso 6.
