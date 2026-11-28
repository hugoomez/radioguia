# Bloqueos

Formato de cada entrada:
### [AAAA-MM-DD HH:MM] <ID tarea> · <título corto>
- **Qué falta / qué falla:**
- **Qué he intentado:**
- **Qué necesito y de quién:** (humano | A | B | C | contrato)
- **Mientras tanto:** (mock que uso / tarea a la que paso)
- **Estado:** abierto | resuelto (PR #)

Cada nueva entrada se inserta **justo encima** de su marcador `<!-- fin-X -->`. Además se abre un issue con `gh issue create --label blocker --label <flujo>`.

## Común

### [2026-11-28 19:30] K02 · Sustituir usuarios en CODEOWNERS
- **Qué falta / qué falla:** `.github/CODEOWNERS` lleva los marcadores `@HUMANO1`, `@HUMANO2`, `@HUMANO3`; el agente no adivina usuarios de GitHub.
- **Qué he intentado:** —
- **Qué necesito y de quién:** humano 1: PR propio (rama `integ/codeowners`) que cambie los marcadores por los usuarios reales (Humano 1 = A/infra, Humano 2 = B/IA, Humano 3 = C/UI).
- **Mientras tanto:** CODEOWNERS solo documenta; la aprobación de contratos la impone el job `guards` de la CI.
- **Estado:** abierto

### [2026-11-28 19:30] K02 · Solo hay un colaborador en el repositorio
- **Qué falta / qué falla:** `gh api repos/hugoomez/radioguia/collaborators` solo devuelve al Humano 1. Los PRs `contract/*` necesitan la aprobación de **otro** humano (GitHub no deja aprobar tu propio PR).
- **Qué he intentado:** —
- **Qué necesito y de quién:** humano 1: invitar a los Humanos 2 y 3 con permiso de escritura (Settings → Collaborators).
- **Mientras tanto:** nada bloqueado en la fase común.
- **Estado:** abierto

### [2026-11-28 19:30] K01 · El repositorio es público, no privado
- **Qué falta / qué falla:** el plan (§2) supone un repo privado; `gh repo view` dice `PUBLIC`. Consecuencia buena: la protección de ramas y el auto-merge están disponibles sin plan de pago. Consecuencia a vigilar: todo lo que se suba es visible (ningún secreto en el repo, nunca; `secretlint` en CI desde K09).
- **Qué he intentado:** no cambio la visibilidad (decisión de los humanos).
- **Qué necesito y de quién:** humanos: confirmar si debe seguir público o pasar a privado (si pasa a privado sin GitHub Pro/Team, revisar K10 "respaldo sin protección").
- **Mientras tanto:** sigo con el repo público.
- **Estado:** abierto

### [2026-11-28 19:30] K01 · `jq` no está instalado en la máquina del Humano 1
- **Qué falta / qué falla:** los planes usan `jq` para leer `docs/plans/status/*.json`.
- **Qué he intentado:** uso `node -e` como alternativa en los scripts de la fase común.
- **Qué necesito y de quién:** humano 1: instalar `jq` (`winget install jqlang.jq`) para los agentes A/B/C. Equivalente sin `jq`: `git show origin/main:docs/plans/status/A.json | node -e "console.log(Object.keys(JSON.parse(require('fs').readFileSync(0)).ready).join('\n'))"`.
- **Mientras tanto:** no bloquea.
- **Estado:** abierto
<!-- fin-común -->

## A · REALTIME
<!-- fin-A -->

## B · AI-PIPELINE
<!-- fin-B -->

## C · PRODUCT-UI
<!-- fin-C -->
