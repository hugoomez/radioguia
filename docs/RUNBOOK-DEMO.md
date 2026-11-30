# Runbook de la demo (viernes 4/12)

Procedimiento del día, sacado de BRIEFING §10 y de INTEGRATION I04/I05. Todo lo que hay que teclear está aquí; lo que
depende de personas va con una casilla para marcar.

> **Regla de oro:** nunca se presenta una grabación como directo. Si se pasa a B2 o B3, quien presenta lo dice en
> voz alta y el proyector lleva la etiqueta "Grabación del ensayo".

## Contactos

| Papel | Nombre | Teléfono |
| --- | --- | --- |
| Presenta (P) | | |
| Guía (micro) | | |
| Técnico en la sala (T, portátil 2) | | |
| Responsable de cuentas (Soniox, LiveKit, Fly, Vercel) | | |

## Variables que hacen falta

En la terminal del portátil 2, nunca en ficheros del repo:

```bash
export SEED_DEMO_PASSWORD=…           # contraseña del usuario demo
export WORKER_URL=https://radioguia-translator.fly.dev
export NEXT_PUBLIC_LIVEKIT_URL=wss://…  # LiveKit Cloud
API=https://<app>                     # URL de producción de la web
```

## T−24 h

- [ ] Saldo de Soniox y límite de conexiones simultáneas revisados en su consola (la demo abre 1 flujo de STT con
      traducción por idioma y 3 conexiones TTS; el TTS admite 3 *streams* a la vez por conexión, issue #27).
- [ ] Plan de LiveKit Cloud con minutos de sobra (cada oyente cuenta).
- [ ] *Deploy* congelado: `git tag demo-2026-12-04 && git push origin demo-2026-12-04`. No se mezcla nada a `main`
      después sin avisar a todos.
- [ ] Worker con máquina caliente: `infra/fly/translator.fly.toml` tiene `min_machines_running = 1`; además, una
      segunda máquina arrancada (`fly scale count 2 -a radioguia-translator`).
- [ ] Comprobación del despliegue:
      ```bash
      APP=<app> WORKER=radioguia-translator.fly.dev CODE=OVIEDO ALLOW_NO_DEMO=1 pnpm check:staging
      ```
- [ ] Último informe de retraso en verde (`docs/reports/latency/`, veredicto ✅). Si no lo hay:
      ```bash
      pnpm latency -- --api $API --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30
      ```
- [ ] Recursos del plan B2 grabados de una sesión real: `fixtures/demo-replay/timeline.json` y
      `fixtures/demo-replay/{es,en,fr,de}.wav` (ver "Regrabar el replay" abajo).
- [ ] Ensayo completo tres veces seguidas sin fallos (hoja en `docs/reports/rehearsals/<n>.md`, INTEGRATION I05).
- [ ] Vídeo de entrega (B3) en el escritorio del portátil 2 y en un USB.

## T−60 min

- [ ] Router 5G propio encendido, con cobertura, y su QR de wifi (`WIFI:T:WPA;S:<ssid>;P:<clave>;;`) en la segunda
      diapositiva. La clave no se versiona.
- [ ] Portátiles 1 y 2 cargados; cable HDMI de reserva.
- [ ] Micrófono de solapa cargado y emparejado con el móvil del guía.
- [ ] Móvil del guía: modo avión + wifi del router, brillo al máximo, "no molestar", la consola abierta una vez para
      comprobar que la pantalla no se apaga (*wake lock*).

## T−30 min

1. Crear y precalentar la sesión:
   ```bash
   pnpm demo:create -- --code OVIEDO --api $API
   ```
   Imprime el enlace de oyentes, el del proyector y la consola del guía. Si ya había una sesión `OVIEDO` activa, la
   termina y crea otra.
2. Comprobar todo lo comprobable por red (sale con 1 si algo crítico falla):
   ```bash
   pnpm demo:health -- --code OVIEDO --api $API --worker $WORKER_URL
   ```
   Debe salir en verde: web (no simulada), worker, LiveKit, login del usuario demo, sesión `OVIEDO` en
   estado `scheduled`/`live` y QR.
3. Portátil 1: abrir el proyector, pulsar `F` (pantalla completa). Debe verse la espera con el QR grande.
4. Portátil 2: el mismo enlace del proyector, con `D` pulsada (capa de depuración).
5. Prueba con tres móviles propios, uno por idioma (al menos un iPhone): escanear, elegir idioma, el guía dice dos
   frases. En la capa `D`, retraso < 2,5 s en los tres idiomas.
- [ ] Todo lo anterior en verde.

## T−5 min

- [ ] Móviles de prueba propios desconectados (no ocupan plazas ni minutos).
- [ ] Volumen del portátil 1 preparado para B2 (audio en inglés por los altavoces).
- [ ] Vídeo B3 abierto en segundo plano en el portátil 2.
- [ ] Proyector de nuevo en la espera (si hace falta, recargar la página).

## Durante la demo: teclas del proyector

| Tecla | Acción |
| --- | --- |
| `F` | Pantalla completa |
| `Q` | QR grande / QR en la esquina |
| `C` | Resaltar el coste durante 6 s |
| `D` | Capa de depuración: estado del worker y, por idioma, modo, oyentes, retraso, p95, cola y velocidad |
| `S` | Forzar la pantalla de resumen |
| `R` | Plan B2: reproducir la grabación del ensayo (otra vez `R` para salir) |
| `Esc` | Cerrar la capa `D` o el resaltado del coste |

**Cómo leer la capa `D`:** arriba, el estado del worker. Debajo, una fila por idioma con modo, oyentes, retraso
actual, p95 (objetivo: < 3 s), cola y velocidad de la voz. Modos: `normal`; `catchup` (acelera la voz para no quedarse
atrás: normal en picos cortos); `captions_only` (solo subtítulos); `degraded` (el TTS falla y los oyentes oyen la voz
original mientras el worker reintenta); `off`. La capa no muestra el RTT con LiveKit.

## Síntoma → acción

| Síntoma | Nivel | Quién | Acción |
| --- | --- | --- | --- |
| Los móviles del público no cargan o tardan mucho | B0 | P | Pedir que usen datos móviles (la app consume 0,03–0,06 Mbit/s); pasar a la diapositiva con el QR de la wifi del router propio. |
| Un móvil concreto no suena | — | T | Que toque la pantalla (iOS exige un toque para el audio); si sigue sin sonar, que recargue: el enlace es el mismo. |
| Consola del guía: "Haz una pausa breve." | — | Guía | Pausa de 2–3 s y seguir. Es el aviso de retraso alto; se quita solo. |
| Consola del guía: "Espera un momento: el … aún suena." | — | Guía | Esperar a que se apague la onda de ese idioma. |
| Capa `D` con un idioma en `degraded` | — | T | El TTS de ese idioma ha fallado: esos oyentes oyen la voz original mientras el worker reintenta. Si dura > 20 s, avisar a P. |
| Portátil 1 o su red fallan | B1 | T | Portátil 2 al proyector con el cable de reserva; misma URL, `F`. |
| Capa `D` en rojo, consola en `worker_down`, o LiveKit/Soniox caídos | B2 | P + T | Pulsar `R` en el proyector: suena la grabación del ensayo en inglés con los cuatro carriles y la etiqueta "Grabación del ensayo". P lo dice en voz alta. Objetivo: < 15 s desde el fallo. |
| `R` no funciona o todo lo anterior falla | B3 | T | Poner el vídeo de entrega desde el escritorio del portátil 2 (copia en USB). |

## Después

```bash
pnpm demo:end -- --code OVIEDO --api $API
```

- [ ] Captura del resumen del proyector (`S`) y del informe de coste del tour.
- [ ] Anotar incidencias en `docs/reports/rehearsals/demo.md`.

## Regrabar el replay (plan B2)

Con el worker real y una sesión en directo en la que el guía (o `tools/fake-guide` con
`fixtures/audio/catedral-es-60s.wav`) dice el texto de BRIEFING §10.5:

```bash
pnpm --filter @radioguia/demo-replay record -- --session <id> --langs en,fr,de --seconds 90 \
  --out fixtures/demo-replay --captions fixtures/captions/demo-catedral.json
```

Valida la línea de tiempo con el contrato y escribe `timeline.json`, los cuatro WAV y los subtítulos. Una persona
revisa las traducciones en el PR. Comprobación: con el portátil **sin conexión a internet**, `R` en el proyector
reproduce la grabación.
