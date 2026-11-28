#!/usr/bin/env bash
# Respaldo del auto-merge (00-COMMON K10): espera a que la CI de un PR termine y, si todo pasa, lo mezcla con squash.
# Uso: pnpm merge-when-green <número-de-PR>   (o: bash scripts/merge-when-green.sh 12)
# Úsalo solo si `gh pr merge --auto --squash` responde que el auto-merge no está disponible.
set -euo pipefail
pr="${1:?Uso: merge-when-green <número-de-PR>}"
echo "Esperando a la CI del PR #$pr…"
if gh pr checks "$pr" --watch --fail-fast --interval 20; then
  gh pr merge "$pr" --squash --delete-branch
  echo "PR #$pr mezclado."
else
  echo "La CI del PR #$pr ha fallado: no se mezcla." >&2
  exit 1
fi
