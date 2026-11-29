#!/usr/bin/env bash
# Comprobación del despliegue (plan A08). Uso:
#   APP=radioguia.vercel.app WORKER=radioguia-translator.fly.dev bash infra/scripts/check-staging.sh
# Opcional: CODE=OVIEDO (código de la demo), ALLOW_NO_DEMO=1 (no falla si la sesión de demo aún no existe).
set -euo pipefail

APP="${APP:?Falta APP (p. ej. radioguia.vercel.app)}"
WORKER="${WORKER:?Falta WORKER (p. ej. radioguia-translator.fly.dev)}"
CODE="${CODE:-OVIEDO}"
APP="${APP#https://}"; APP="${APP%/}"
WORKER="${WORKER#https://}"; WORKER="${WORKER%/}"

fail=0
ok() { printf '✅ %s\n' "$1"; }
ko() { printf '❌ %s\n' "$1"; fail=1; }

# curl sin -k: si el certificado TLS no es válido, falla.
if body=$(curl -fsS --max-time 10 "https://$APP/api/v1/health"); then
  if echo "$body" | grep -q '"ok":true'; then ok "web: /api/v1/health → $body"; else ko "web: health sin ok:true ($body)"; fi
  if echo "$body" | grep -q '"mock":true'; then ko "web: la producción está en modo simulado (NEXT_PUBLIC_MOCK_API=1)"; fi
else
  ko "web: https://$APP/api/v1/health no responde o TLS inválido"
fi

if body=$(curl -fsS --max-time 10 "https://$WORKER/healthz"); then
  ok "worker: /healthz → $body"
else
  ko "worker: https://$WORKER/healthz no responde o TLS inválido"
fi

expiry=$(echo | openssl s_client -servername "$APP" -connect "$APP:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null || true)
if [ -n "$expiry" ]; then ok "TLS de la web: ${expiry#notAfter=}"; else ko "TLS de la web: no se pudo leer el certificado"; fi

status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$APP/l/$CODE")
if [ "$status" = "200" ]; then ok "web: /l/$CODE → 200"; else ko "web: /l/$CODE → $status"; fi

join=$(curl -s --max-time 10 -w '\n%{http_code}' "https://$APP/api/v1/join/$CODE")
join_status="${join##*$'\n'}"
join_body="${join%$'\n'*}"
if [ "$join_status" = "200" ]; then
  if node -e '
    const j = JSON.parse(process.argv[1]);
    const okShape = /^[a-z0-9]{12}$/.test(j.sessionId) && /^[A-Z2-9]{6}$/.test(j.joinCode) &&
      Array.isArray(j.langs) && j.langs[0] === "es" && typeof j.tour?.title === "string";
    if (!okShape) process.exit(1);
    console.log(`${j.joinCode} · ${j.state} · ${j.langs.join(",")} · ${j.tour.title}`);
  ' "$join_body"; then ok "JoinInfo de $CODE válido"; else ko "JoinInfo de $CODE no cumple el contrato: $join_body"; fi
elif [ "${ALLOW_NO_DEMO:-0}" = "1" ]; then
  printf '⚠️  /api/v1/join/%s → %s (sin sesión de demo; ALLOW_NO_DEMO=1)\n' "$CODE" "$join_status"
else
  ko "/api/v1/join/$CODE → $join_status (¿falta pnpm demo:create -- --code $CODE?)"
fi

exit $fail
