# Informes de prueba de carga (plan A15)

Cada ejecución de `pnpm loadtest -- …` escribe aquí dos ficheros con el mismo nombre:

- `AAAA-MM-DD-HHMM-<entorno>.md` — informe legible.
- `AAAA-MM-DD-HHMM-<entorno>.json` — datos crudos (por *bot* y agregados).

`<entorno>` es `local` (LiveKit de Docker + `mock-translator`) o `cloud` (LiveKit Cloud + worker en Fly.io).

## Formato del informe Markdown

```markdown
# Prueba de carga · <entorno> · <fecha y hora>

- Comando: `pnpm loadtest -- --api … --code … --listeners 40 --langs en:15,fr:10,de:10,es:5 --duration 180 --chaos 0.2 --procs 4`
- Commit: <sha corto> · Worker: <versión de /healthz> · LiveKit: <url sin credenciales>

## Criterios

| Criterio | Objetivo | Resultado | |
| --- | --- | --- | --- |
| Bots conectados a la vez | ≥ 30 (objetivo 40) | 40 | ✅ |
| Uniones fallidas | 0 | 0 | ✅ |
| p95 de unión | < 5 s | 1,2 s | ✅ |
| Huecos de audio > 200 ms | < 1 / min / bot | 0,1 | ✅ |
| Recuperación con caos (p95) | < 5 s | 2,8 s | ✅ |
| Bots perdidos con caos | 0 | 0 | ✅ |
| CPU del worker | < 70 % | 22 % | ✅ |

## Por idioma

| Idioma | Bots | Primera trama p50/p95 | Finales/min | Retraso subtítulos p50/p95 |
| --- | --- | --- | --- | --- |

## Incidencias

Lo que haya fallado o llamado la atención, con la hora.
```
