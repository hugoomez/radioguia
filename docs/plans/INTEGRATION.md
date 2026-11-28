# Integración final, pulido y preparación de la demo

> **Cuándo:** del miércoles 2/12 a las 00:00 al jueves 3/12 a las 18:00 (congelación). Algunas piezas empiezan antes: el vídeo (lunes 30) y el primer e2e completo (martes 1 por la tarde).
> **Quién:** el **Agente A actúa como integrador** (es dueño de `apps/web/e2e/specs/integration/`, de los scripts de demo y del despliegue). Cada fallo lo arregla **el dueño de la carpeta** afectada, con su flujo normal de PR. Los humanos ejecutan las pruebas con dispositivos reales, los ensayos y deciden los recortes.
> **Ramas:** `integ/NN-nombre` solo para los humanos; los agentes siguen usando `feat/A|B|C-…` (las tareas de integración tienen IDs `I01…`, p. ej. `feat/A-I02-e2e-completo`).

---

## 0. Criterios de entrada

Se empieza la integración cuando en `main` están estas claves de estado (o los humanos deciden empezar sin alguna, anotándolo en BLOCKERS):

- A: `api.sessions`, `api.join`, `client.http`, `deploy.staging`, `realtime.listener`, `realtime.guide`, `realtime.projector`, `realtime.reconnect`, `deploy.translator`, `demo.tooling`
- B: `worker.multilang`, `pipeline.lag`, `worker.rpc`, `worker.resilience`, `bench.latency`, `report.cost`, `replay.assets`
- C: `ui.listener.player`, `ui.listener.end`, `ui.projector`, `ui.guide.console`, `ui.guide.preflight`

Comprobación rápida (cualquier agente o humano):

```bash
git fetch -q origin && for x in A B C; do echo "== $x"; git show origin/main:docs/plans/status/$x.json | jq -r '.ready|keys[]'; done
```

---

## 1. Tareas de integración

### I01 · Matriz de configuración de producción [DEMO] · A · mié 2, 02:00

- Revisar que en Vercel (producción) `NEXT_PUBLIC_MOCK_API=0` y `NEXT_PUBLIC_MOCK_REALTIME=0`; en las *previews*, a 1.
- Worker real desplegado (`image=real`), `STT_ENGINE=soniox-cascade`, `TTS_PROVIDER=soniox`, `DEFAULT_TTS_VOICE` elegida, `AI_DAILY_BUDGET_USD=20`.
- `infra/scripts/check-staging.sh` en verde; `pnpm demo:health` en verde.
- Documento `infra/CONFIG-MATRIX.md` con cada variable y su valor esperado por entorno (sin valores secretos: solo "definida/no definida").
- **Aceptación:** los dos scripts en verde y la matriz revisada por el Humano 1.

### I02 · E2E completo: guía → oyentes en 3 idiomas [DEMO] · A (spec) + dueños (arreglos) · mar 1 tarde → mié 2

- **Archivo:** `apps/web/e2e/specs/integration/full-tour.spec.ts`.
- **Escenario** (un único test con varios contextos de navegador):
  1. Contexto **guía** (Chromium, micrófono falso con `fixtures/audio/catedral-es-60s.wav`): inicia sesión con el usuario demo, crea una sesión del tour de Oviedo, completa la comprobación previa (5 filas `ok` o `warn` solo en *wake lock*) y pulsa "Empezar a emitir".
  2. Contexto **proyector** (Chromium 1920×1080) con la `projectorUrl`: ve `waiting` con el QR y el código.
  3. Contextos **oyentes**: `en` (WebKit iPhone 15), `fr` (Chromium Pixel 7), `de` (WebKit iPhone 15) y `es` (Chromium Pixel 7) entran por `joinUrl`, eligen idioma y pulsan "Empezar a escuchar".
  4. **Comprobaciones durante el audio** (≤ 75 s):
     - Cada oyente de `en|fr|de` recibe ≥ 4 subtítulos finales en su idioma y **contiene** el término del glosario esperado: `en` "Cross of the Angels" o "Victory Cross"; `fr` "Croix des Anges" o "Croix de la Victoire"; `de` "Engelskreuz" o "Siegeskreuz" (insensible a mayúsculas).
     - Cada oyente tiene suscrita exactamente una pista de audio (la de su idioma; `guide-mic` para `es`) y el elemento `<audio>` está reproduciendo (`!paused`, `currentTime` avanzando).
     - El proyector pasa a `live` y muestra 4 carriles con texto; el contador de oyentes llega a 4.
     - La consola del guía muestra 4 oyentes y los 3 medidores de retraso con valor.
     - `status.langs[x].lagP95Ms < 3500` en los tres idiomas (margen sobre 3 000 por la carga de CI; el objetivo real lo mide el banco de B).
  5. **Cambio de idioma:** el oyente `fr` cambia a `de` y recibe subtítulos en alemán en < 5 s.
  6. **Corte de red:** el oyente `en` pasa 8 s `offline` → banner de reconexión → vuelve y su historial incluye los subtítulos emitidos durante el corte (*backfill*).
  7. **Cierre:** el guía pulsa "Terminar tour" → en ≤ 8 s los oyentes ven la pantalla de cierre en su idioma; el oyente `de` envía 5 estrellas; el proyector pasa a `summary`; `GET /api/v1/sessions/:id/summary` devuelve 4 idiomas con métricas y la valoración.
- **Dos modos:**
  - `pnpm e2e -- --project=integration` en CI con `mock-translator` (rápido, determinista; los términos del glosario están en la línea de tiempo grabada).
  - `pnpm e2e:staging -- full-tour` contra producción con el worker real (workflow `e2e-staging.yml` con `workflow_dispatch`; los secretos los pone un humano en GitHub Actions). Se ejecuta el martes por la tarde, el miércoles y el jueves por la mañana.
- **Aceptación:** verde 3 veces seguidas en producción; cada fallo abre un issue `bug` con la etiqueta del dueño (`A`, `B` o `C`) y la captura/traza de Playwright adjunta como artefacto.

### I03 · Carga y retraso combinados en producción [DEMO] · B (banco) + A (carga) · mié 2, mañana

- `pnpm latency -- --api https://<app> --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30` (que lanza la carga de A con 30 *bots*) y, a la vez, 3 móviles reales de los humanos en la sala.
- `pnpm loadtest -- --api https://<app> --code <CODE> --listeners 40 --chaos 0.2 --duration 180` contra LiveKit Cloud (avisar antes al Humano 1 por el consumo de minutos).
- **Aceptación:** informe de retraso ✅ (§8.5 del briefing) y de carga ✅ (plan A, A15), guardados en `docs/reports/`; si alguno falla, los dueños aplican sus planes de ajuste y se repite el jueves a primera hora.

### I04 · Modo demo y plan B [DEMO] · A + B + C · mié 2

1. **Sesión de demo:** `pnpm demo:create -- --code OVIEDO` crea la sesión con `isDemo`, precalienta y devuelve las URLs; `pnpm demo:end` la cierra; `pnpm demo:health` comprueba todo lo comprobable por red.
2. **Plan B0 (red):** segunda diapositiva con QR de unión a la wifi del router propio (`WIFI:T:WPA;S:<ssid>;P:<clave>;;` generado por un humano; no se versiona la clave).
3. **Plan B2 (*replay* si falla la red o un proveedor):** tecla `R` en el proyector reproduce `fixtures/demo-replay/timeline.json` con el audio en inglés por los altavoces y los cuatro carriles, con la etiqueta "Grabación del ensayo". Comprobación: con el portátil **sin conexión a internet**, `R` funciona (los recursos están precargados: el proyector descarga la línea de tiempo y los WAV al abrirse; A lo garantiza en A11 con `fetch` + `Cache Storage` o *blobs* en memoria). Si no se puede garantizar sin red, el plan B2 es el vídeo (B3).
4. **Plan B3 (vídeo/audio pregrabado):** el vídeo de entrega y una grabación de pantalla del ensayo del jueves (proyector + audio en inglés) en el escritorio y en un USB. Un humano lo prepara.
5. **Ensayo del fallo:** durante un ensayo, apagar el router a mitad del discurso y ejecutar el plan B2 en < 15 s.
- **Aceptación:** los tres planes ensayados al menos una vez; `docs/RUNBOOK-DEMO.md` (de B) los describe paso a paso.

### I05 · Ensayo de la demo con el guion del briefing [DEMO] · humanos (con los agentes atentos a BLOCKERS) · mié 2 tarde y jue 3

- **Guion:** tabla segundo a segundo de §1.3 del briefing y texto del guía de §10.5.
- **Montaje:** como el día real: portátil 1 con el proyector (o una TV), router propio, Android del guía con micrófono de solapa, 6–10 móviles de personas distintas (incluidos al menos 2 iPhone y 2 Android), de los que ninguno es del equipo técnico salvo el del guía.
- **Protocolo de cada ensayo:**
  1. T−30: `RUNBOOK-DEMO.md` completo, `pnpm demo:health` en verde.
  2. Cronómetro desde "Sacad el móvil": anotar a qué segundo oye cada persona la primera frase traducida.
  3. Durante el discurso, T observa la capa `D` en el portátil 2 y anota el p95 por idioma.
  4. Tras el cierre: anotar qué vio cada persona (cierre, idioma correcto), el resumen del proyector y cualquier rareza visual.
  5. Rellenar la hoja de ensayo (abajo) en `docs/reports/rehearsals/<n>.md`.
- **Criterios de "listo para el viernes" (go/no-go):** 3 ensayos seguidos con: ≥ 80 % de los móviles oyendo en < 20 s desde el escaneo, p95 < 3 s en los tres idiomas, 0 errores visibles en el proyector, cierre correcto en todos los móviles, y el plan B2 ejecutado con éxito al menos una vez.
- **Hoja de ensayo:**

  | Campo | Valor |
  | --- | --- |
  | Fecha/hora, versión (`git rev-parse --short HEAD`) | |
  | Móviles (modelo, SO, navegador, idioma) y segundo de primera traducción | |
  | p95 por idioma (capa `D`) y máximo observado | |
  | Nombres propios bien escritos en subtítulos (sí/no por término) | |
  | Incidencias (qué, cuándo, quién lo vio) | |
  | Decisión (OK / corregir / recortar) | |

### I06 · Comprobación en iPhone y Android reales (lista para los humanos) [DEMO] · lun 30 (primera ronda), mié 2 y jue 3

Resultado en `docs/reports/device-checks.md`, una tabla por dispositivo. Marcar ✅/❌ y anotar el detalle.

**Dispositivos mínimos:** iPhone con iOS 18.4 o superior (Safari), iPhone con iOS 26 si hay alguno, Android reciente con Chrome, Android Samsung con Samsung Internet, el Android del guía.

**Oyente (cada dispositivo):**
- [ ] El QR del proyector se escanea a 5 m con la cámara del sistema y abre el navegador por defecto.
- [ ] La página de entrada carga en < 3 s con datos móviles 4G; el idioma preseleccionado es el del teléfono.
- [ ] "Empezar a escuchar": suena en < 5 s, sin pedir un segundo toque (si aparece "Toca para activar el sonido", anotarlo).
- [ ] Con auriculares con cable y con auriculares Bluetooth (anotar si el Bluetooth añade retraso perceptible).
- [ ] Subtítulos legibles al sol (salir a la calle) en claro y en "modo sol".
- [ ] Cambiar de idioma: el audio cambia sin cortes largos.
- [ ] "Voz original de fondo" se oye al 15 %.
- [ ] Modo bolsillo: pantalla negra, se despierta con un toque, el audio sigue.
- [ ] La pantalla **no** se apaga sola durante 10 minutos (*wake lock*).
- [ ] **Bloquear la pantalla (iPhone):** anotar qué pasa (se espera que el audio se corte); al desbloquear aparece "Toca para seguir escuchando" y al tocar vuelve en < 5 s con los subtítulos perdidos.
- [ ] **Bloquear la pantalla (Android):** anotar si el audio sigue.
- [ ] Cambiar a otra app 30 s y volver: igual que el punto anterior.
- [ ] Modo avión 10 s y volver: "Reconectando…" y recuperación automática.
- [ ] Modo de bajo consumo activado (iOS) / ahorro de batería (Android): sigue funcionando.
- [ ] Batería consumida en 20 minutos con pantalla encendida (anotar %).
- [ ] Fin del tour: pantalla de cierre en su idioma; la reseña se envía.
- [ ] Rotar a horizontal: la pantalla sigue siendo usable.
- [ ] Texto al tamaño máximo (A+ ×4 y tamaño de texto del sistema grande): sin desbordes.
- [ ] VoiceOver / TalkBack: el botón "Empezar a escuchar" y el selector de idioma se anuncian bien.

**Guía (Android del guía y un iPhone de prueba):**
- [ ] Permiso de micrófono y comprobación previa en verde con el micrófono de solapa.
- [ ] 20 minutos emitiendo con la pantalla encendida: sin cortes; batería consumida.
- [ ] Silenciar/activar el micro se refleja en los oyentes ("El guía empezará en un momento" / vuelve).
- [ ] En iPhone: pasar Safari a segundo plano corta el micrófono (esperado); al volver, la consola lo indica y se recupera.
- [ ] "Escuchar un idioma" permite oír la traducción en los auriculares del guía.

**Proyector:**
- [ ] Legible desde la última fila de la sala (subtítulos y cifras).
- [ ] La transición del QR y los carriles se ven fluidos en el portátil de la demo.
- [ ] Teclas `F`, `Q`, `C`, `D`, `S`, `R` funcionan.

### I07 · Lista final de pulido [DEMO salvo lo marcado] · dueños · jue 3 hasta las 15:00

| # | Punto | Dueño |
| --- | --- | --- |
| 1 | Todos los textos revisados por un humano en es/en/fr/de (sin anglicismos, registro correcto) | C |
| 2 | Traducciones del glosario revisadas en los subtítulos reales del último ensayo; ajustar `fixtures/glossary/oviedo.json` y el *seed* si algún término sale mal | B (glosario) + A (*seed*) |
| 3 | Favicon, título de pestaña y metadatos de compartir (`og:image`) en landing y `/l/[code]` | C |
| 4 | QR: tamaño y contraste probados a 5 m con 3 móviles distintos | C + humanos |
| 5 | Ningún estado sin diseñar en el recorrido de la demo (repasar `docs/design/DEBT.md` y cerrar los de prioridad alta) | C |
| 6 | Proyector sin parpadeos al cambiar el retraso de color; cifras con coma decimal | C |
| 7 | Sin `console.error` ni avisos de CSP en el recorrido completo | A + C |
| 8 | Capa `D` y teclas ocultas no aparecen salvo al pulsarlas | C |
| 9 | Voz TTS final elegida y probada con los nombres propios de la demo | B + humanos |
| 10 | `AI_DAILY_BUDGET_USD` y saldo de Soniox revisados; límites de concurrencia comprobados | humanos |
| 11 | Sesiones de prueba antiguas terminadas; código `OVIEDO` libre | A |
| 12 | Lighthouse final en landing, entrada y reproductor (≥ 90 / 100) | C |
| 13 | Informe final de retraso y coste para el pitch (cifras de `docs/reports/latency/` y del informe de coste) | B |
| 14 | `[EXTRA]` Landing completa, PWA, vibración | C |
| 15 | `[EXTRA]` Vista previa de voces, CSV, transcripción | A + B + C |

### I08 · Congelación [DEMO] · jue 3, 18:00

1. `main` en verde; `pnpm e2e:staging -- full-tour` en verde en producción.
2. Etiqueta `demo-2026-12-04` (`git tag demo-2026-12-04 && git push origin demo-2026-12-04`) y en Vercel "promover" ese despliegue como producción fija; el worker en Fly.io con la imagen de esa versión (`fly releases` anotado en el runbook).
3. Desactivar auto-merge en `main` hasta el viernes por la tarde (`gh repo edit --enable-auto-merge=false` lo hace un humano); después de la congelación solo se mezclan arreglos críticos aprobados por los tres humanos.
4. Los agentes paran. Los humanos hacen el último ensayo del jueves por la noche con la versión congelada.

---

## 2. Calendario de integración

| Momento | Qué | Quién |
| --- | --- | --- |
| lun 30, 13:00 | `ui.video-ready` → grabación del vídeo en el casco antiguo con el guion corto (landing 10 s, guía preparando el tour 15 s, la visita con 3 turistas oyendo en 3 idiomas 60–90 s, el proyector 20 s, coste y cierre 20 s) | Humanos (C atento a arreglos) |
| lun 30, noche | Montaje y entrega del vídeo | Humanos |
| mar 1, tarde | Primera ejecución de I02 en producción; primera ronda de I06 | A + humanos |
| mié 2, mañana | I01, I03 | A, B |
| mié 2, tarde | I04 y primer ensayo (I05) | Todos |
| jue 3, mañana | Segundo y tercer ensayo, I07 | Todos |
| jue 3, 18:00 | I08 congelación | A + humanos |
| jue 3, noche | Último ensayo con la versión congelada | Humanos |
| vie 4 | Demo (§10.4 del briefing: T−24 h ya hecho, T−60, T−30, T−5) | Humanos |

---

## 3. Gestión de fallos durante la integración

- Todo fallo es un issue `bug` con la etiqueta del dueño, `demo-critical` si afecta al recorrido de la demo, pasos para reproducir y evidencia (traza de Playwright, captura o vídeo del móvil).
- **Prioridad:** `demo-critical` antes que todo; dentro de eso, lo que ve el jurado (proyector, audio del oyente) antes que lo que ve el guía.
- Los agentes revisan cada hora `gh issue list --label bug --label <letra> --state open` y los resuelven en su flujo normal (un PR por fallo).
- Si un arreglo exige tocar carpetas de dos flujos, se divide en dos PRs coordinados (primero el que no rompe nada por sí solo).
- **Regla de recorte el jueves:** si a las 12:00 del jueves una función no está estable, se oculta (bandera o ruta retirada) en lugar de arreglarla a la carrera. El orden de recorte está en la sección 7 de cada plan.
