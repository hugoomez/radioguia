# Radioguía — Briefing técnico para la implementación

> **Aviso (28/11):** el reparto de agentes y carpetas de §0, §5 y el Anexo A queda sustituido por `docs/plans/` y `docs/plans/ownership.json`. Letras nuevas: A = Tiempo real/backend/infra, B = Pipeline de IA, C = Producto/UI.

> **Versión:** 1.0 · **Fecha:** sábado 28 de noviembre de 2026 · **Autor:** arquitectura técnica
> **Estado:** CONGELADO para el arranque. Cualquier cambio en §5, §6 o §7 se hace con un PR etiquetado `contract-change` que aprueban los tres humanos.
> **Demo en directo:** viernes 4 de diciembre de 2026. **Vídeo de entrega:** objetivo lunes 30 de noviembre por la noche (las bases dicen "lunes 1 de diciembre", pero el 1 de diciembre de 2026 es martes: los humanos confirman la fecha con la organización; los agentes trabajan con el lunes 30 como fecha límite).

---

## 0. Cómo usar este documento (léelo primero, agente)

Este briefing es la única fuente de verdad. Está escrito para que tres agentes de Claude Code trabajen **en paralelo y sin hacer preguntas**. Si algo no está especificado, aplica en este orden:

1. Lo que diga este documento, aunque te parezca mejorable. Si de verdad lo es, anótalo en `docs/DECISIONS.md` y sigue.
2. La opción **más simple que funcione en la demo del viernes**.
3. La documentación oficial actual de la librería (no tu memoria). Antes de usar una API externa, abre su documentación; las versiones de este documento se verificaron el 28/11/2026, pero las firmas exactas pueden cambiar.
4. Si dos opciones empatan, la que menos toque carpetas de otro agente.

**Los tres agentes y sus carpetas** (detalle en §5 y Anexo A):

| Agente | Nombre | Es dueño de |
| --- | --- | --- |
| **A** | Plataforma | `packages/contracts`, `packages/db`, `packages/config`, `apps/web/src/app/api`, `apps/web/src/server`, autenticación, despliegue, CI, arnés de e2e |
| **B** | Experiencia | Toda la interfaz: `apps/web/src/app/(marketing|guide|listener|projector)`, `apps/web/src/components`, `apps/web/src/features`, `packages/i18n`, estilos y animaciones |
| **C** | Tiempo real e IA | `apps/translator` (worker), `packages/pipeline`, `tools/*`, `fixtures/audio`, `fixtures/captions` |

**Reglas que no se negocian:**

- Nunca crees cuentas, nunca introduzcas datos de pago, nunca pegues claves en el código, en issues ni en mensajes. Las cuentas y las claves las crean los humanos (§13). Si te falta una clave, usa el modo simulado (`MOCK`) y sigue trabajando.
- Ningún secreto en el repositorio. `.env*` está en `.gitignore`; solo se versiona `.env.example`.
- Trabaja en tu rama (`a/…`, `b/…`, `c/…`) y en tu propio `git worktree`. PRs pequeños; CI en verde antes de mezclar. Nunca hagas push a `main`.
- No edites carpetas de otro agente. Si necesitas algo de otro, abre un issue con la etiqueta `needs-A`, `needs-B` o `needs-C` y, mientras tanto, usa un *mock* detrás de la interfaz del contrato.
- Los contratos de §6 se copian **tal cual** a `packages/contracts` en la primera hora. Nadie los cambia sin `contract-change`.
- Todo el texto visible de la app está en español de España (guía) o en el idioma del turista (oyente). Nada de "Lorem ipsum".

---

## 1. Resumen del producto y de la demo objetivo

### 1.1 Qué es

**Radioguía convierte el móvil del guía y los de los turistas en un sistema de radioguías con traducción simultánea por IA.** El guía habla en español a su móvil (con un micrófono de solapa). Cada turista escanea un QR, entra desde el navegador sin instalar nada, elige su idioma y oye al guía en directo, en su idioma, con voz sintética y subtítulos, en sus propios auriculares. Quien entiende español oye la voz original del guía con un retraso mínimo.

**La clave económica:** la transcripción y la traducción se hacen **una vez por idioma**, y esa única voz traducida se reparte a todos los oyentes de ese idioma. El coste depende del número de idiomas y de los minutos hablados, **no del número de oyentes**.

### 1.2 Alcance para el viernes 4 de diciembre

| Incluido (obligatorio) | Incluido si sobra tiempo (P2) | Fuera de alcance |
| --- | --- | --- |
| Web app responsive (PWA instalable) para guía, turista y proyector; landing | Motor alternativo voz a voz (Gemini Live Translate) detrás de un *flag* | App nativa iOS/Android (se diseña el camino, no se construye) |
| Español → inglés, francés, alemán (italiano y portugués habilitables por configuración) | Condensación con LLM cuando el retraso es alto | Pagos reales, comisiones de propinas, Stripe |
| Voz traducida + subtítulos en directo + voz original para hispanohablantes | Guardar transcripción del tour (opt-in del guía) | Multi-guía simultáneo en una empresa (el modelo de datos lo admite, la UI no) |
| Glosario por tour (transcripción y traducción) | Importar glosario desde CSV | Grabación del audio |
| Panel del guía en directo: oyentes por idioma, retraso, "traducción sonando" | Vibración/aviso háptico al guía en Android | Idiomas de origen distintos del español |
| Pantalla de proyector para la demo | Reconexión con *backfill* de subtítulos por RPC | |
| Cierre del tour: enlace de propina del guía y reseña 1–5 | | |
| Plan B de la demo (red propia, vídeo de respaldo) | | |

### 1.3 Guion de la demo, segundo a segundo

**Escenario:** sala del concurso. Proyector conectado al portátil 1 (pantalla de proyector en Chrome a pantalla completa). Guía (Persona G) de pie con un Android y un micrófono de solapa inalámbrico. Persona P presenta. Persona T vigila el panel técnico en el portátil 2. Router 5G propio encendido (plan B de red). Sesión de demo creada con código **`OVIEDO`** y motores precalentados (§10).

**Antes de empezar (T−30 min a T−1 min):** checklist de §10.4 en verde. El proyector muestra la pantalla "Esperando oyentes" con el QR gigante.

| Tiempo | Quién | Qué pasa en la sala | Qué pasa en el sistema | Qué ve el jurado |
| --- | --- | --- | --- | --- |
| 0:00 | P | "Antes de contaros nada: sacad el móvil y escanead el QR." | Proyector en estado `waiting`, QR de 60 % de alto con `radioguia…/l/OVIEDO` debajo. | QR enorme, el título "Visita a la Catedral de Oviedo" y un contador "0 oyentes". |
| 0:03–0:20 | Jurado | Escanean con la cámara. | El navegador abre `/l/OVIEDO`. La página preselecciona el idioma del navegador (`navigator.language`). Cada oyente pulsa **"Empezar a escuchar"** (desbloquea audio en iOS y pide *wake lock*). | En su móvil: tarjeta del tour, selector de idioma con el nombre del idioma en su lengua (English, Français, Deutsch, Español), botón grande. En el proyector: el contador sube con una animación por idioma ("3 English · 2 Français · 2 Deutsch"). |
| 0:20 | P | "¿Ya estáis? Os presento a nuestro guía." | Cuando el guía empieza a hablar (`status.guide.speaking`) o T pulsa `Q`, el QR del proyector se encoge a la esquina en 600 ms y aparecen los cuatro carriles de subtítulos. | Cuatro carriles: Español (original), English, Français, Deutsch. Indicador rojo "EN DIRECTO". |
| 0:22–1:05 | G | Habla en español el texto de §10.5 sobre la Catedral, la Cámara Santa y el prerrománico, como en una visita real. | Audio del guía → LiveKit → worker → Soniox (4 flujos) → segmentador → TTS → 3 pistas `tr-en/fr/de`. | En sus auriculares/altavoz: la traducción en su idioma, unos 2 s detrás del guía. En su pantalla: subtítulos palabra a palabra. En el proyector: subtítulos de los 4 idiomas a la vez, medidor de retraso por idioma (verde < 2,5 s) y el coste acumulado del tour en céntimos subiendo despacio. Los nombres propios (Santullano, Naranco, Alfonso II el Casto, Cámara Santa) salen bien escritos gracias al glosario. |
| 1:05–1:12 | G | "Fijaos: da igual que seáis diez o sesenta, la traducción cuesta lo mismo." | — | En el proyector, T pulsa `C`: se resalta el contador de coste: **"Coste de este tour: ≈ 4 céntimos · 9 oyentes · 3 idiomas"**. |
| 1:12–1:20 | G | "Muchas gracias, ¡hasta la próxima visita!" y pulsa **"Terminar tour"**. | Estado `ending` → el worker vacía las colas (máx. 4 s) → `ended`. | En su móvil: pantalla de cierre en su idioma con "Dejar propina" y estrellas de reseña. En el proyector: resumen animado: duración, oyentes por idioma, retraso medio y p95, coste total. |
| 1:20–1:30 | P | "Esto es Radioguía. Ahora os contamos por qué importa." | El proyector pasa a modo resumen fijo; P cambia a las diapositivas con `Alt+Tab`. | — |

**Criterio de éxito de la demo:** ≥ 80 % de los móviles del jurado oyen la traducción en < 20 s desde que escanean; retraso p95 < 3 s durante el discurso; cero pantallas de error visibles en el proyector.

---

## 2. Usuarios y flujos completos

### 2.1 Actores

- **Guía** (autenticado): crea tours, configura idiomas y glosario, emite y cierra.
- **Oyente / turista** (anónimo): entra por QR, elige idioma, escucha y lee subtítulos, deja reseña o propina.
- **Proyector** (autenticado por clave de sesión en la URL): solo lectura, para la demo y para pantallas en museos.
- **Worker traductor** (servicio): participante técnico de la sala.

### 2.2 Flujo del guía

```
Registro/Inicio de sesión → Panel (lista de tours) → Crear tour (3 pasos) → Detalle del tour
  → "Preparar emisión" (comprobación previa) → Consola en directo → "Terminar tour" → Resumen
```

**G1. Registro e inicio de sesión** (`/entrar`, `/registro`)
- Email + contraseña (Better Auth). Sin verificación de email para el concurso (flag `REQUIRE_EMAIL_VERIFICATION=false`).
- Campos del perfil al registrarse: nombre visible, ciudad (por defecto "Oviedo").
- Estados: `idle`, `submitting`, `error_credentials` ("Email o contraseña incorrectos"), `error_network`, `success` → `/app`.

**G2. Panel** (`/app`)
- Lista de tours (tarjetas): título, idiomas, nº de términos del glosario, última emisión. Botón "Nuevo tour".
- Estado vacío: ilustración + "Crea tu primer tour en un minuto" + botón. Se ofrece "Usar el tour de ejemplo: Catedral de Oviedo" (clona el *seed*).
- Indicador del plan y del consumo del mes ("3,2 de 5 h de traducción").

**G3. Crear/editar tour** (`/app/tours/nuevo`, `/app/tours/[tourId]`), asistente de 3 pasos con guardado automático (borrador):
1. **Datos:** título (obligatorio, 3–80 caracteres), descripción (≤ 500, se usa como contexto para la IA), ciudad.
2. **Idiomas:** español como origen (fijo). Destino: chips seleccionables `en`, `fr`, `de`, `it`, `pt`; mínimo 1, máximo según plan (Gratis: 0 — solo audio; Guía: 3; Empresa: 5; Demo: 4). Por cada idioma, selector de voz con botón "Escuchar muestra" (reproduce una frase fija sintetizada vía `/api/v1/voices/preview`).
3. **Glosario:** tabla editable con: término en español, tipo (lugar, persona, arte, otro), y traducción por idioma (vacía = "dejar igual"). Botones: "Añadir", "Pegar lista" (un término por línea), "Cargar términos de Oviedo" (inserta el glosario del *seed*). Límite: 200 términos por tour. Validación: sin duplicados (insensible a mayúsculas y tildes).
- Errores: `VALIDATION` en línea por campo; `QUOTA_EXCEEDED` si se piden más idiomas que el plan (con CTA "Ver planes").

**G4. Preparar emisión** (`/app/tours/[tourId]/emitir`): crea una sesión (`POST /api/v1/tours/:tourId/sessions`) y muestra la **comprobación previa**, con 5 comprobaciones que se ponen en verde una a una:
1. Permiso de micrófono concedido (`getUserMedia`).
2. Nivel de micrófono: "Di algo" → medidor VU; verde si supera −40 dBFS durante 300 ms.
3. Conexión a LiveKit (se conecta a la sala y mide RTT).
4. Worker listo: al abrir esta pantalla se llama a `POST /sessions/:id/start` (abre la sala, arranca el worker y devuelve el token del guía); verde cuando llega `status.state === 'live'` (≤ 8 s). Desde ese momento los oyentes ya pueden entrar y ven "El guía empezará en un momento".
5. Pantalla encendida: *wake lock* concedido (si no se puede, aviso amarillo, no bloquea).
- Muestra el QR y el código de 6 caracteres; botones "Pantalla completa del QR", "Copiar enlace", "Compartir" (Web Share API).
- Botón principal **"Empezar a emitir"** (deshabilitado hasta que 1–4 estén en verde): publica la pista `guide-mic` y lleva a la consola en directo.

**G5. Consola en directo** (`/app/directo/[sessionId]`)
- Botón central grande de micrófono (silenciar/activar) con medidor de nivel en anillo y estado "Hablando".
- Por idioma, una fila con: nombre, nº de oyentes, medidor de retraso (verde < 2,5 s, ámbar 2,5–4,5 s, rojo > 4,5 s), indicador **"traducción sonando"** (onda animada mientras la cola de audio de ese idioma no está vacía), modo (`normal`, `catchup`, `captions_only`, `degraded`).
- Banner de aviso cuando cualquier idioma está en rojo más de 3 s: **"Haz una pausa breve: la traducción va con retraso"**. Desaparece al volver a verde.
- Subtítulo en español en directo (lo que el sistema está entendiendo), para que el guía vea si un nombre se transcribe mal.
- Contador de "frases marcadas como no entendidas" por los oyentes (evento `flag`).
- Botones secundarios: "Mostrar QR" (hoja a pantalla completa), "Escuchar un idioma" (el guía se suscribe a `tr-xx` para comprobar), "Pausar" (detiene la traducción, el audio original sigue), "Terminar tour" (confirmación en diálogo).
- Estados de la consola: `connecting`, `live`, `mic_muted`, `paused`, `reconnecting` (banner "Reconectando… tu voz no se está enviando"), `worker_down` (banner rojo "La traducción no está disponible; los oyentes oyen tu voz original"), `ending`, `ended`.
- Errores: permiso de micro revocado → diálogo con instrucciones; pestaña en segundo plano en iOS → al volver, "Toca para reanudar" (Safari corta el micro en segundo plano; §14).

**G6. Cierre y resumen** (`/app/sesiones/[sessionId]`)
- Al pulsar "Terminar tour": `POST /api/v1/sessions/:id/end` → el worker deja de traducir, termina de reproducir lo que tenga en cola (máx. 4 s) y publica `status.state='ended'`. Los oyentes pasan a la pantalla de cierre.
- Resumen: duración, minutos hablados, oyentes máximos por idioma, retraso p50/p95 por idioma, coste estimado de IA, frases marcadas, valoraciones recibidas (media y comentarios), enlace para descargar la transcripción si estaba activada.
- La pantalla de cierre del oyente muestra el **enlace de propina** que el guía configura en su perfil (`tip_url`, p. ej. su enlace de pago propio) y el **enlace de reseña** (`review_url`, p. ej. Google o TripAdvisor). Radioguía no procesa pagos.

### 2.3 Flujo del turista (oyente)

```
Escanea QR → /l/[code] (página de entrada) → elige idioma → "Empezar a escuchar"
  → /l/[code]/escuchar (reproductor) → fin del tour → pantalla de cierre (propina, reseña)
```

**T1. Página de entrada** (`/l/[code]`, `?lang=xx` opcional para preseleccionar)
- Carga `GET /api/v1/join/:code`. Muestra: título del tour, nombre del guía, ciudad, idiomas disponibles, estado.
- Selector de idioma: botones grandes con el **endónimo** (English, Français, Deutsch, Italiano, Português, Español) — nunca banderas. Preselección: `?lang` > idioma guardado en `localStorage` > `navigator.language` > `en`.
- Aviso legal breve: "La traducción se genera automáticamente con IA. No grabamos tu voz ni la del guía." en el idioma elegido, con enlace a privacidad.
- Botón **"Empezar a escuchar"**: en el mismo gesto del usuario se llama a `room.startAudio()` y a `navigator.wakeLock.request('screen')`.
- Recomendación visual: "Ponte los auriculares" con icono.

**T2. Reproductor** (`/l/[code]/escuchar`)
- Zona superior: estado ("En directo", "Reconectando…", "Pausa del guía"), idioma actual (tocar para cambiar), indicador de retraso (solo icono de color; el número en un *tooltip*).
- Zona central: subtítulos. Línea actual grande (≥ 28 px), palabra a palabra; 3 líneas anteriores atenuadas; desplazamiento suave.
- Zona inferior: botón play/pausa local, volumen, interruptor "Voz original de fondo" (mezcla el audio original al 15 %), tamaño de letra A−/A+, "No he entendido esto" (marca la última frase → evento `flag`).
- **Modo bolsillo** (botón con icono de luna): pantalla negra pura con solo la línea actual en gris tenue, para ahorrar batería en pantallas OLED con la pantalla encendida. Un toque la despierta.
- Cambiar de idioma: hoja inferior con los idiomas; al cambiar se desuscribe la pista anterior y se suscribe la nueva sin reconectar (< 300 ms de silencio).

**Estados y errores del oyente** (cada uno con pantalla o banner diseñado, traducido a 6 idiomas):

| Estado | Disparador | Qué ve | Acción |
| --- | --- | --- | --- |
| `loading` | Carga inicial | Esqueleto de la tarjeta | — |
| `not_found` | 404 en `/join/:code` | "No encontramos este tour" | Campo para escribir el código |
| `scheduled` | Sesión creada pero no emitida | "El tour empieza enseguida" + animación | Reintenta `GET /join` cada 5 s |
| `ready` | Sesión en directo, aún sin tocar el botón | Botón "Empezar a escuchar" | — |
| `connecting` | Tras pulsar | Spinner con onda | — |
| `waiting_guide` | Sala abierta pero `status.guide.micPublished === false` | "El guía empezará en un momento" con la onda en reposo | Pasa a `live` al publicarse `guide-mic` |
| `live` | Audio y subtítulos llegando | Reproductor | — |
| `audio_blocked` | `room.canPlaybackAudio === false` | Capa "Toca para activar el sonido" | `room.startAudio()` en el toque |
| `reconnecting` | `RoomEvent.Reconnecting` o fallo de red | Banner ámbar "Reconectando…"; los subtítulos se mantienen | Automático (§2.4) |
| `degraded` | `status.langs[xx].mode` es `degraded` o no llega audio traducido en 5 s mientras el guía habla | Badge "Oyendo la voz original" y se activa la pista original al 100 % | Vuelve sola al recuperarse |
| `captions_only` | Cuota agotada o TTS caído | Badge "Solo subtítulos" | — |
| `paused` | `status.state === 'paused'` | "El guía ha hecho una pausa" | — |
| `ended` | `status.state === 'ended'` o sesión terminada | Pantalla de cierre | Propina, reseña |
| `full` | `SESSION_FULL` en el token | "El grupo está completo" | — |
| `unsupported` | Sin WebRTC (`RTCPeerConnection` ausente) | "Abre este enlace en Safari o Chrome" + copiar enlace | — |
| `backgrounded` | `visibilitychange` a `hidden` en iOS | Al volver: capa "Toca para seguir escuchando" | `room.startAudio()` + re-solicitar *wake lock* |
| `offline` | `navigator.onLine === false` | Banner rojo "Sin conexión" | Reintento al volver `online` |

**T3. Pantalla de cierre:** "Gracias por venir" en su idioma, estrellas 1–5, comentario opcional (≤ 500 caracteres), botón "Dejar propina" (abre `tip_url` en otra pestaña) y "Escribir una reseña" (abre `review_url`). Envío: `POST /api/v1/sessions/:id/feedback`.

### 2.4 Reconexión y continuidad (oyente y guía)

1. `livekit-client` gestiona por sí mismo los reinicios ICE (`Reconnecting` → `Reconnected`). Durante esa fase el oyente ve el banner y conserva los subtítulos.
2. Si la sala se desconecta del todo (`Disconnected` con motivo distinto de `CLIENT_INITIATED`), el cliente reintenta con espera exponencial (0,5 s, 1 s, 2 s, 4 s, 8 s, luego cada 10 s, sin límite mientras la pestaña esté visible), pidiendo un token nuevo con el mismo `anonId`.
3. Al reconectar, el oyente pide al worker los subtítulos perdidos por RPC (`rg.captions.backfill`, §6.5) desde su último `seq`; los pinta sin animación.
4. El guía: si se cae, el worker mantiene las sesiones de Soniox abiertas con *keepalive* hasta 10 minutos; al volver el micro, continúa. Pasados 10 minutos sin guía y sin oyentes, el worker cierra la sesión (`ended`, motivo `guide_timeout`).

### 2.5 Flujo del proyector

`/p/[sessionId]?k=<projectorKey>` → valida clave → token de solo suscripción → estados `waiting` (QR gigante), `live` (carriles), `summary` (resumen). Atajos de teclado en §10.2.

---

## 3. Arquitectura

### 3.1 Vista general

```mermaid
flowchart LR
  subgraph Clientes["Navegadores"]
    G["App del guía<br/>Next.js PWA<br/>micrófono"]
    L["App del oyente<br/>Next.js PWA<br/>N móviles"]
    P["Proyector<br/>Next.js"]
  end

  subgraph Vercel["Vercel (región fra1)"]
    W["apps/web<br/>Next.js 16<br/>UI + API REST"]
  end

  subgraph LK["LiveKit Cloud"]
    SFU["SFU WebRTC<br/>sala rg_{sessionId}"]
  end

  subgraph Fly["Fly.io (Europa)"]
    T["apps/translator<br/>Node 24 worker"]
  end

  DB[("Neon Postgres<br/>eu-central-1")]
  SX["Soniox<br/>STT + traducción<br/>stt-rt-v6"]
  SXT["Soniox TTS<br/>tts-rt-v2"]

  G -- "HTTPS: login, tours, sesión, token" --> W
  L -- "HTTPS: join, token, feedback" --> W
  P -- "HTTPS: token proyector" --> W
  W -- "SQL" --> DB
  W -- "HTTPS + Bearer: start/stop" --> T
  T -- "HTTPS + Bearer: métricas" --> W

  G -- "WebRTC: pista guide-mic" --> SFU
  SFU -- "guide-mic (Opus)" --> T
  T -- "pistas tr-en, tr-fr, tr-de" --> SFU
  T -- "data: caption, status" --> SFU
  SFU -- "1 pista según idioma + data" --> L
  SFU -- "solo data" --> P
  SFU -- "data: status" --> G

  T -- "WSS: PCM 16 kHz x 4 flujos" --> SX
  SX -- "tokens original + traducción" --> T
  T -- "WSS: texto por segmento" --> SXT
  SXT -- "PCM 24 kHz" --> T
```

### 3.2 Componentes y responsabilidades

| Componente | Tecnología | Responsabilidad | No hace |
| --- | --- | --- | --- |
| `apps/web` (UI) | Next.js 16 App Router, React 19, Tailwind v4, shadcn/ui, Motion, `livekit-client` | Todas las pantallas; captura del micro del guía; reproducción y subtítulos del oyente; proyector | No habla con Soniox ni ve sus claves |
| `apps/web` (API) | Route handlers de Next.js, Better Auth, Drizzle, `livekit-server-sdk` | Auth, CRUD de tours y glosario, sesiones, tokens de LiveKit, códigos de acceso, *feedback*, cuotas, recepción de métricas | No procesa audio |
| `apps/translator` | Node 24, TypeScript, `@livekit/rtc-node`, `@soniox/node`, Fastify | Por sesión: se une a la sala, recibe la voz del guía, la envía a Soniox, segmenta, sintetiza, controla el retraso, publica pistas y eventos, mide | No accede a la base de datos (recibe todo en `start` y devuelve métricas por HTTP). Sin estado persistente |
| `packages/pipeline` | TypeScript puro, sin E/S | Segmentador, controlador de retraso, condensador ligero, medidor de coste, *ring buffer* de subtítulos | Nada de red |
| `packages/contracts` | Zod 4 | Esquemas, constantes, nombres de salas/pistas/temas, precios | Lógica |
| LiveKit Cloud | SFU gestionado | Transporte de audio WebRTC y mensajes de datos; reconexión | — |
| Soniox | API WebSocket | STT en streaming con traducción integrada, contexto y términos; TTS en streaming | — |
| Neon | Postgres serverless | Persistencia | — |

**Por qué el worker no usa `AgentSession` de LiveKit Agents:** `AgentSession` está pensado para conversaciones agente-usuario (turnos, interrupciones, LLM). Nuestro caso es una difusión 1→N sin turnos: un oyente nunca habla. Usamos directamente `@livekit/rtc-node` (el SDK sobre el que se construye Agents), igual que el ejemplo oficial de Google `gemini-live-translate-livekit`, que crea **una sesión de traducción por idioma compartida por todos los oyentes** de ese idioma y publica pistas `translator-{lang}`. Es exactamente nuestro patrón. LiveKit tiene además un módulo `livekit.agents.beta.translation` (Python, beta); no lo usamos porque está en beta, es Python y no aporta segmentación con glosario.

### 3.3 Flujo de audio de extremo a extremo

```mermaid
sequenceDiagram
  autonumber
  participant G as Guía (navegador)
  participant S as LiveKit SFU
  participant T as Worker traductor
  participant X as Soniox STT+traducción
  participant V as Soniox TTS
  participant E as Oyente español
  participant O as Oyente inglés

  G->>S: Publica guide-mic (Opus 48 kHz, DTX, RED)
  S->>E: Reenvía guide-mic (retraso ~0,2-0,4 s)
  S->>T: Reenvía guide-mic
  T->>T: AudioStream a PCM 16 kHz mono, tramas de 20 ms
  T->>X: Flujo "es" (solo transcripción)
  T->>X: Flujo "en" (one_way a en), igual fr y de
  X-->>T: tokens original (es) con start_ms/end_ms
  X-->>T: tokens translation (en) por trozos, antes del final de la frase
  T->>S: data rg.caption.v1 (parcial y final) para es y en
  T->>T: Segmentador decide "trozo pronunciable"
  T->>T: Controlador de retraso elige velocidad 1.0-1.3
  T->>V: Texto del segmento + velocidad (stream_id nuevo)
  V-->>T: PCM 24 kHz en trozos
  T->>T: Re-muestreo a 48 kHz, AudioSource.captureFrame
  T->>S: Pista tr-en
  S->>O: Reenvía tr-en (solo a quien se suscribe)
  T->>S: data rg.status.v1 cada 1 s (oyentes, retraso, cola, coste)
  S->>G: status (panel del guía)
```

### 3.4 Flujo de control de una sesión

```mermaid
sequenceDiagram
  autonumber
  participant G as Guía
  participant W as apps/web API
  participant DB as Postgres
  participant T as Worker
  participant S as LiveKit

  G->>W: POST /api/v1/tours/:tourId/sessions
  W->>DB: INSERT broadcast_session (scheduled, join_code)
  W-->>G: sessionId, joinCode, joinUrl, projectorUrl
  G->>W: POST /api/v1/sessions/:id/start
  W->>S: CreateRoom rg_{id} (maxParticipants 150, emptyTimeout 600)
  W->>T: POST /v1/sessions/:id/start (config + token translator)
  T->>S: Join como "translator"
  T-->>W: 202 {state: starting}
  W->>DB: UPDATE status = live
  W-->>G: token del guía
  G->>S: Join como guide_{userId} y publica guide-mic
  T->>S: status.state = live
  Note over T,S: ... tour en directo ...
  G->>W: POST /api/v1/sessions/:id/end
  W->>T: POST /v1/sessions/:id/stop
  T->>S: status.state = ending, vacía colas, ended
  T->>W: POST /api/internal/sessions/:id/summary
  W->>DB: UPDATE status = ended, summary
```

### 3.5 Decisiones de topología

- **Una sala por sesión** (`rg_{sessionId}`). Un único participante técnico `translator` publica **todas** las pistas traducidas (`tr-en`, `tr-fr`, …). Menos participantes, menos señalización.
- **Suscripción selectiva:** los oyentes se conectan con `autoSubscribe: false` y se suscriben solo a la pista de su idioma (o a `guide-mic` si eligen español). El proyector no se suscribe a audio.
- **TTS perezoso:** el worker transcribe y traduce todos los idiomas configurados (subtítulos siempre disponibles; coste ≈ 0,12 $/h por flujo), pero **solo sintetiza voz para idiomas con ≥ 1 oyente** (atributo `lang` de los participantes). En modo demo la síntesis de los idiomas configurados se mantiene activa siempre, para que el primer oyente no espere.
- **Worker sin estado:** recibe en `start` todo lo que necesita (idiomas, glosario, contexto, voces, límites) y devuelve métricas por HTTP. Si el worker se reinicia, la sesión se recupera llamando otra vez a `start` (idempotente): lo hace la API al recibir el *webhook* `participant_left` del traductor, y también la consola del guía si deja de recibir `status` durante 10 s (llama a `POST /sessions/:id/start`).
- **Regiones:** todo en Europa. Vercel `fra1`; Neon `aws-eu-central-1` (Fráncfort); Fly.io en `cdg` (París) —la región de Madrid de Fly.io está en desuso tras su consolidación de regiones—; si `cdg` no aparece en `fly platform regions`, usar `fra`. Soniox: endpoint UE si nos conceden la residencia de datos (se pide a soporte), si no, el global.

## 4. Stack elegido y justificación

Versiones verificadas el 28/11/2026. Regla: instalar con `@latest` dentro de la versión mayor indicada y fijar la versión exacta en `pnpm-lock.yaml`. Si una versión mayor nueva aparece durante la semana, **no** se actualiza.

### 4.1 Tabla de decisiones

| Capa | Elección | Versión | Por qué | Alternativa descartada |
| --- | --- | --- | --- | --- |
| Lenguaje | TypeScript estricto en todo el repo | 5.x | Un solo lenguaje para los 3 agentes; contratos compartidos con Zod | Python para el worker (mejor ecosistema de Agents, pero rompe los contratos compartidos) |
| Runtime | Node.js | 24 LTS | LTS activa; `@livekit/rtc-node` publica binarios nativos para linux-x64 | Bun (problemas conocidos de `rtc-node` con recarga en caliente) |
| Monorepo | pnpm workspaces + Turborepo | pnpm 11, turbo 2 | Caché de tareas, filtros por paquete, estándar | Nx (más pesado) |
| Lint/format | Biome | 2.x | Una herramienta rápida para lint y formato | ESLint + Prettier |
| Frontend | Next.js App Router + React | Next 16.x (LTS activa), React 19 | SSR para la landing y la página de entrada (carga rápida tras el QR), route handlers para la API en el mismo despliegue | Vite SPA + API aparte (dos despliegues) |
| Estilos | Tailwind CSS | 4.x | Tokens en CSS (`@theme`), requerido por shadcn v4 | — |
| Componentes | shadcn/ui (CLI v4) sobre Radix | CLI 4.x | Código propio, accesible, con MCP y *skills* para agentes | MUI, Chakra |
| Componentes de voz | LiveKit **Agents UI** (registro shadcn `@agents-ui`) | última | Visualizadores de audio ya hechos (`agent-audio-visualizer-aura`, `-bar`, `-wave`) integrados con `@livekit/components-react` | Hacer visualizadores desde cero |
| Animaciones de la landing | Magic UI (registro shadcn `@magicui`) | última | Bloques animados para marketing (*blur-fade*, *marquee*, *number-ticker*) | Aceternity (más recargado) |
| Animación de la app | Motion (`motion` para React) | última (12.x o superior) | *Springs*, `AnimatePresence`, `layout`; respeta `prefers-reduced-motion` | CSS a mano |
| Iconos | lucide-react | última | Incluido con shadcn | — |
| Cliente tiempo real | `livekit-client` + `@livekit/components-react` | 2.x | Reconexión, `startAudio()`, suscripción selectiva, RPC | WebRTC a mano |
| QR | `qrcode` (SVG en servidor) | 1.x | QR nítido para proyector y descarga | — |
| Auth | Better Auth (email + contraseña) + adaptador Drizzle | 1.7.x estable | Autoalojado, sin cuenta externa, soporta Next 16 (`proxy.ts`) | Clerk (otra cuenta), Auth.js (integrado en Better Auth) |
| ORM / BD | Drizzle ORM + drizzle-kit + `@neondatabase/serverless` | última | Tipado, migraciones SQL legibles | Prisma (binario, arranque lento) |
| Base de datos | Neon Postgres | Postgres 17 | Plan gratuito suficiente (1 GB, escala a cero), región Fráncfort | Supabase (pausa proyectos inactivos) |
| Validación | Zod | 4.x | `z.toJSONSchema()` nativo para publicar JSON Schema | — |
| Worker HTTP | Fastify | 5.x | Ligero, validación con Zod vía `fastify-type-provider-zod` | Express |
| SFU | LiveKit Cloud (plan Build; subir a Ship la semana de la demo si hace falta, §11) | — | 100 participantes simultáneos gratis; SDKs maduros; reconexión | Autoalojar `livekit-server` (plan B, §14) |
| SDK LiveKit en el worker | `@livekit/rtc-node` | 1.x | `AudioStream`, `AudioSource`, `LocalAudioTrack`, `publishData`, RPC | `@livekit/agents` (pensado para diálogo) |
| Tokens LiveKit | `livekit-server-sdk` | 2.x | `AccessToken` con *grants* y atributos | — |
| STT + traducción | **Soniox `stt-rt-v6`** con `translation.one_way` | v6 | Traduce **mientras se habla** (trozos antes de acabar la frase), contexto con `terms` y `translation_terms` (glosario), endpoint UE, ≈ 0,12 $/h por flujo con la traducción incluida | Deepgram Nova-3 + LLM + TTS (tres proveedores, más retraso, sin glosario de traducción nativo) |
| TTS | **Soniox `tts-rt-v2`** (WebSocket) | v2 | Mismo proveedor y clave; streaming; `speed` 0,7–1,3 (necesario para el control de retraso); cada voz habla los 60+ idiomas; ≈ 0,70 $/h de audio generado | Cartesia Sonic 3 (fallback configurable: `speed` 0,6–1,5, ~90–190 ms; más caro), ElevenLabs Flash v2.5 (`speed` solo 0,7–1,2) |
| Motor alternativo (P2) | Gemini 3.5 Live Translate (`gemini-3.5-live-translate-preview`) | preview | Voz a voz nativo que se mantiene "unos segundos" detrás del orador; 70+ idiomas | OpenAI `gpt-realtime-translate` (sin glosario ni selección de voz; voz que imita al orador) |
| SDK Soniox | `@soniox/node` | 2.x | Tipado, *keepalive* automático en pausa, TTS multiplexado | WebSocket a mano |
| Tests | Vitest, Playwright Test | Vitest 3+, Playwright 1.5x | Estándar | Jest |
| Logs | pino (JSON) | 9.x | Rápido; Fly.io recoge stdout | — |
| Métricas | prom-client en el worker (`/metrics`) + tabla `session_metric` | — | p50/p95 consultables sin cuenta externa | Datadog |
| Errores (opcional) | Sentry | — | Solo si los humanos crean la cuenta; si no, logs | — |
| Despliegue web | Vercel | — | *Preview* por PR, `fra1` | — |
| Despliegue worker | Fly.io, Docker, 1 máquina `shared-cpu-2x` 2 GB + 1 en *standby* | — | Proceso de larga duración con binarios nativos, región europea | Vercel/Lambda (no admiten procesos largos con WebRTC) |

### 4.2 Herramientas para que los agentes diseñen mejores interfaces

Verificadas y mantenidas a 28/11/2026. **Agente B** las instala el primer día; A y C instalan solo Playwright MCP.

| Herramienta | Para qué | Instalación |
| --- | --- | --- |
| **Plugin `frontend-design`** (oficial de Anthropic, marketplace `claude-plugins-official`) | *Skill* que da a Claude un proceso de diseño antes de escribir UI: tipografía, paleta, evita la estética genérica de IA | Dentro de Claude Code: `/plugin install frontend-design@claude-plugins-official` y `/reload-plugins` |
| **Playwright MCP** (`microsoft/playwright-mcp`) | Abrir la app, hacer `browser_take_screenshot` y `browser_snapshot` (árbol de accesibilidad), emular dispositivos | `claude mcp add playwright npx @playwright/mcp@latest` y, para móvil, `claude mcp add playwright-iphone -- npx @playwright/mcp@latest --device "iPhone 15"` |
| **shadcn CLI v4 + MCP** | Buscar, previsualizar y añadir componentes de cualquier registro (`@shadcn`, `@agents-ui`, `@magicui`) | `pnpm dlx shadcn@latest init` en `apps/web`; MCP: `pnpm dlx shadcn@latest mcp init --client claude` (comprobar con `--help`) |
| **Registro LiveKit Agents UI** | Visualizadores de audio y controles listos | `pnpm dlx shadcn@latest registry add @agents-ui` y `pnpm dlx shadcn@latest add @agents-ui/agent-audio-visualizer-aura` |
| **Magic UI** (registro shadcn, ~150+ componentes animados; tiene *skill* propia) | Solo landing: `blur-fade`, `number-ticker`, `marquee`, `border-beam`, `animated-beam` | `pnpm dlx shadcn@latest add @magicui/blur-fade` (repetir por componente) |

**Bucle de revisión visual obligatorio (Agente B):** por cada pantalla terminada, capturas con Playwright MCP en **iPhone 15 (390×844)**, **Pixel 7 (412×915)** y **1920×1080** (proyector), en modo claro y oscuro. B compara cada captura con la lista de §9.8 y corrige antes de abrir el PR. Las capturas se adjuntan al PR (carpeta `apps/web/e2e/__screenshots__/`).

---

## 5. Estructura del monorepo

```
radioguia/
├── CLAUDE.md                       # Reglas para agentes (humanos). Resume §0.
├── README.md                       # Cómo arrancar en local (A)
├── package.json                    # scripts raíz (A)
├── pnpm-workspace.yaml             # (A)
├── turbo.json                      # (A)
├── biome.json                      # (A)
├── .env.example                    # todas las variables de §13, sin valores (A)
├── .github/workflows/ci.yml        # (A)
├── docs/
│   ├── BRIEFING.md                 # este documento (humanos)
│   ├── DECISIONS.md                # registro de decisiones (todos, solo añadir)
│   └── RUNBOOK-DEMO.md             # checklist del día de la demo (C redacta, humanos validan)
├── apps/
│   ├── web/                        # Next.js 16
│   │   ├── src/app/
│   │   │   ├── (marketing)/page.tsx                    # B · landing
│   │   │   ├── (marketing)/privacidad/page.tsx         # B
│   │   │   ├── (auth)/entrar, registro                 # B (UI) — A (lógica en src/server/auth)
│   │   │   ├── (guide)/app/...                         # B · panel, tours, emitir, directo, sesiones
│   │   │   ├── (listener)/l/[code]/page.tsx            # B · entrada
│   │   │   ├── (listener)/l/[code]/escuchar/page.tsx   # B · reproductor
│   │   │   ├── (projector)/p/[sessionId]/page.tsx      # B · proyector
│   │   │   ├── api/v1/...                              # A · API pública (§6.2)
│   │   │   ├── api/internal/...                        # A · callbacks del worker
│   │   │   └── api/auth/[...all]/route.ts              # A · Better Auth
│   │   ├── src/server/             # A · auth.ts, db.ts, livekit.ts, worker-client.ts, quotas.ts, rate-limit.ts
│   │   ├── src/lib/api-client.ts   # A · cliente fetch tipado con los contratos (lo usa B)
│   │   ├── src/components/ui/      # B · shadcn generados
│   │   ├── src/components/agents-ui/ # B · Agents UI generados
│   │   ├── src/components/brand/   # B · Logo, LiveDot, LangChip, LagMeter, CaptionLane, Waveform, QrPanel
│   │   ├── src/features/realtime/  # B · hooks useGuideBroadcast, useListenerSession, useProjectorFeed
│   │   │   └── mock/               # B · MockRealtimeDriver (reproduce fixtures/captions)
│   │   ├── src/styles/tokens.css   # B · tokens de diseño (§9.2)
│   │   ├── proxy.ts                # A · protección de rutas /app (Next 16)
│   │   ├── e2e/                    # A · arnés y fixtures; B · specs de UI; C · specs de tiempo real
│   │   └── playwright.config.ts    # A
│   └── translator/                 # C · worker
│       ├── src/index.ts            # Fastify: /healthz, /metrics, /v1/sessions/*
│       ├── src/auth.ts             # verificación Bearer
│       ├── src/session/SessionManager.ts   # mapa sessionId → TourSession, idempotencia
│       ├── src/session/TourSession.ts      # ciclo de vida de una sesión
│       ├── src/livekit/room.ts             # join, suscripción a guide-mic, atributos de oyentes
│       ├── src/livekit/publishers.ts       # una AudioSource + LocalAudioTrack por idioma
│       ├── src/livekit/data.ts             # publishData caption/status, RPC backfill/ping
│       ├── src/engines/types.ts            # interfaces SttTranslateEngine, TtsEngine
│       ├── src/engines/soniox/stt.ts
│       ├── src/engines/soniox/tts.ts
│       ├── src/engines/cartesia/tts.ts     # fallback
│       ├── src/engines/gemini/live.ts      # P2
│       ├── src/engines/mock/               # motores falsos deterministas para tests
│       ├── src/metrics/                    # prom-client, reporter HTTP a la web
│       ├── Dockerfile
│       └── fly.toml
├── packages/
│   ├── contracts/                  # A · §6 tal cual. Congelado.
│   ├── db/                         # A · esquema Drizzle (§7), migraciones, seed del tour de Oviedo
│   ├── pipeline/                   # C · lógica pura (§8), 100 % testeada
│   ├── i18n/                       # B · textos del oyente en es, en, fr, de, it, pt (tipados)
│   └── config/                     # A · tsconfig base, biome compartido
├── tools/
│   ├── fake-guide/                 # C · publica un WAV como si fuera el guía
│   ├── loadtest/                   # C · N oyentes simulados con rtc-node
│   ├── latency/                    # C · escenario de 3 min + informe p50/p95
│   └── demo-replay/                # C · graba eventos de una sesión y los reproduce
└── fixtures/
    ├── audio/                      # C · WAV 16 kHz mono (los graban los humanos)
    │   ├── catedral-es-60s.wav
    │   └── monologo-es-3min.wav
    ├── captions/demo-catedral.json # C · eventos reales grabados; B los usa en modo mock
    └── glossary/oviedo.json        # A · glosario del seed (§8.3)
```

**Scripts raíz** (`package.json`):

| Script | Qué hace |
| --- | --- |
| `pnpm dev` | `turbo dev` → web en `:3000`, worker en `:8787` |
| `pnpm dev:mock` | web con `NEXT_PUBLIC_MOCK_REALTIME=1` (sin LiveKit ni Soniox) |
| `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` | vía turbo en todos los paquetes |
| `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed` | Drizzle en `packages/db` |
| `pnpm e2e` | Playwright en `apps/web` |
| `pnpm fake-guide -- --session <id> --wav fixtures/audio/catedral-es-60s.wav` | C |
| `pnpm loadtest -- --session <id> --listeners 40 --langs en,fr,de` | C |
| `pnpm latency -- --session <id> --wav fixtures/audio/monologo-es-3min.wav` | C, imprime tabla p50/p95/max |

**Andamiaje inicial (Agente A, hora 0):**

```bash
corepack enable && corepack prepare pnpm@latest-11 --activate
pnpm dlx create-turbo@latest radioguia --package-manager pnpm   # luego borrar los ejemplos
pnpm dlx create-next-app@latest apps/web --ts --tailwind --app --src-dir --turbopack --import-alias "@/*" --use-pnpm
# comprobar banderas con --help si alguna ha cambiado
cd apps/web && pnpm dlx shadcn@latest init
```

---

## 6. Contratos entre componentes

Todo lo de esta sección vive en `packages/contracts/src/*.ts` y se exporta desde `packages/contracts/src/index.ts`. Se genera además `packages/contracts/schema/*.json` con `z.toJSONSchema()` en `pnpm build`. Los ejemplos son la especificación: el Agente A los copia; B y C los importan desde `@radioguia/contracts`.

### 6.1 Constantes, idiomas y nombres

```ts
// packages/contracts/src/constants.ts
import { z } from 'zod';

export const CONTRACTS_VERSION = 1 as const;

export const SOURCE_LANG = 'es' as const;
export const TARGET_LANGS = ['en', 'fr', 'de', 'it', 'pt'] as const;
export const LangSchema = z.enum(['es', 'en', 'fr', 'de', 'it', 'pt']);
export const TargetLangSchema = z.enum(TARGET_LANGS);
export type Lang = z.infer<typeof LangSchema>;
export type TargetLang = z.infer<typeof TargetLangSchema>;

export const LANG_META: Record<Lang, { endonym: string; bcp47: string; colorVar: string }> = {
  es: { endonym: 'Español',   bcp47: 'es-ES', colorVar: '--lang-es' },
  en: { endonym: 'English',   bcp47: 'en-GB', colorVar: '--lang-en' },
  fr: { endonym: 'Français',  bcp47: 'fr-FR', colorVar: '--lang-fr' },
  de: { endonym: 'Deutsch',   bcp47: 'de-DE', colorVar: '--lang-de' },
  it: { endonym: 'Italiano',  bcp47: 'it-IT', colorVar: '--lang-it' },
  pt: { endonym: 'Português', bcp47: 'pt-PT', colorVar: '--lang-pt' },
};

// Nombres de sala, identidades, pistas, temas y RPC
export const roomName = (sessionId: string) => `rg_${sessionId}`;
export const IDENTITY = {
  guide: (userId: string) => `guide_${userId}`,
  translator: 'translator',
  listener: (anonId: string) => `listener_${anonId}`,
  projector: (nonce: string) => `projector_${nonce}`,
} as const;
export const TRACK = {
  guideMic: 'guide-mic',
  translated: (lang: TargetLang) => `tr-${lang}` as const,
} as const;
export const TOPIC = {
  caption: 'rg.caption.v1',   // translator → todos
  status:  'rg.status.v1',    // translator → todos, 1 Hz
  control: 'rg.control.v1',   // guide → translator
  flag:    'rg.flag.v1',      // listener → translator
} as const;
export const RPC = {
  backfill: 'rg.captions.backfill', // listener → translator
  ping:     'rg.ping',              // cualquiera → translator (sincronía de reloj)
} as const;
export const PARTICIPANT_ATTR = { lang: 'lang', role: 'role' } as const; // role: guide|listener|projector|translator

// Códigos de acceso: 6 caracteres. Los GENERADOS usan un alfabeto sin ambigüedades (sin 0, O, 1, I, L).
// El esquema acepta cualquier mayúscula para permitir códigos elegidos en el plan demo (p. ej. "OVIEDO").
// La entrada del usuario se normaliza con toUpperCase() y trim() antes de validar.
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JoinCodeSchema = z.string().regex(/^[A-Z2-9]{6}$/);
export const SessionIdSchema = z.string().regex(/^[a-z0-9]{12}$/); // nanoid(12) minúsculas+dígitos

// Límites
export const LIMITS = {
  maxGlossaryTerms: 200,
  maxTargetLangsPerSession: 6,
  maxSessionMinutes: 240,         // por debajo del límite de 300 min por flujo de Soniox
  maxParticipantsPerRoom: 150,
  captionMaxChars: 600,
  backfillMaxSegments: 50,
  guideAbsenceTimeoutMin: 10,
} as const;

// Precios usados para el contador de coste (USD). Revisar si cambian.
export const PRICING = {
  updatedAt: '2026-11-28',
  sonioxSttUsdPerStreamHour: 0.12,   // incluye traducción
  sonioxTtsUsdPerAudioHour: 0.70,
  cartesiaUsdPerMillionChars: 50,
} as const;

// Umbrales del control de retraso (ms). §8.5
export const LAG = {
  greenMaxMs: 2500,
  amberMaxMs: 4500,
  dropAboveMs: 7000,
  guideAlertAfterMs: 3000,
} as const;
```

### 6.2 API REST (apps/web)

Base: `https://<APP_URL>/api/v1`. JSON UTF-8. Autenticación del guía: cookie de sesión de Better Auth. Errores con el formato de `ApiErrorSchema`. Todas las respuestas se validan con Zod en el servidor antes de enviarse (en desarrollo, lanza si no cumplen).

| Método y ruta | Auth | Request | Response 2xx | Errores |
| --- | --- | --- | --- | --- |
| `GET /me` | guía | — | `Me` | 401 |
| `PATCH /me` | guía | `MeUpdate` | `Me` | 400, 401 |
| `GET /tours` | guía | — | `{ tours: Tour[] }` | 401 |
| `POST /tours` | guía | `TourCreate` | 201 `Tour` | 400, 401, 402 `QUOTA_EXCEEDED` |
| `GET /tours/:tourId` | dueño | — | `TourDetail` (incluye glosario) | 401, 403, 404 |
| `PATCH /tours/:tourId` | dueño | `TourUpdate` | `Tour` | 400, 401, 403, 404 |
| `DELETE /tours/:tourId` | dueño | — | 204 (archiva) | 401, 403, 404 |
| `PUT /tours/:tourId/glossary` | dueño | `{ terms: GlossaryTermInput[] }` (reemplaza todo) | `{ terms: GlossaryTerm[] }` | 400, 401, 403, 404 |
| `POST /tours/:tourId/clone-demo` | guía | — | 201 `Tour` (copia del tour de Oviedo) | 401 |
| `POST /voices/preview` | guía | `{ lang, voice }` | `audio/mpeg` (frase fija, cacheada) | 400, 401, 503 |
| `POST /tours/:tourId/sessions` | dueño | `SessionCreate` | 201 `SessionCreated` | 401, 403, 404, 402 |
| `POST /sessions/:sessionId/start` | dueño | — | `SessionStarted` (token del guía) | 401, 403, 404, 409 `SESSION_NOT_STARTABLE`, 503 `WORKER_UNAVAILABLE` |
| `POST /sessions/:sessionId/token/guide` | dueño | — | `LiveKitCredentials` (para reconectar) | 401, 403, 409 |
| `POST /sessions/:sessionId/end` | dueño | — | `{ state: 'ending' }` | 401, 403, 404 |
| `GET /sessions/:sessionId/summary` | dueño | — | `SessionSummary` | 401, 403, 404 |
| `GET /join/:code` | público | — | `JoinInfo` | 404 |
| `POST /join/:code/token` | público, *rate limit* 10/min por IP | `ListenerTokenRequest` | `LiveKitCredentials` | 404, 409 `SESSION_NOT_LIVE`, 409 `SESSION_FULL`, 429 |
| `POST /sessions/:sessionId/projector-token` | `?k=` clave del proyector | — | `LiveKitCredentials` | 403, 404 |
| `POST /sessions/:sessionId/feedback` | público, 3/min por IP | `FeedbackCreate` | 201 | 400, 404, 429 |
| `POST /api/internal/sessions/:sessionId/metrics` | Bearer `INTERNAL_CALLBACK_SECRET` | `MetricsBatch` | 204 | 401 |
| `POST /api/internal/sessions/:sessionId/summary` | Bearer | `WorkerSummary` | 204 | 401 |
| `POST /api/internal/livekit/webhook` | firma de LiveKit (`WebhookReceiver`) | evento LiveKit | 200 | 401 |

```ts
// packages/contracts/src/api.ts
import { z } from 'zod';
import { LangSchema, TargetLangSchema, JoinCodeSchema, SessionIdSchema, LIMITS } from './constants';

export const ApiErrorCode = z.enum([
  'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION', 'QUOTA_EXCEEDED',
  'SESSION_NOT_STARTABLE', 'SESSION_NOT_LIVE', 'SESSION_FULL', 'RATE_LIMITED',
  'WORKER_UNAVAILABLE', 'INTERNAL',
]);
export const ApiErrorSchema = z.object({
  error: z.object({ code: ApiErrorCode, message: z.string(), details: z.unknown().optional() }),
});

export const PlanSchema = z.enum(['free', 'guia', 'empresa', 'evento', 'demo']);
export const MeSchema = z.object({
  userId: z.string(), email: z.email(), displayName: z.string().min(1).max(60),
  city: z.string().max(60), tipUrl: z.url().nullable(), reviewUrl: z.url().nullable(),
  plan: PlanSchema,
  usage: z.object({ month: z.string(), translationMinutes: z.number(), quotaMinutes: z.number() }),
});
export const MeUpdateSchema = MeSchema.pick({ displayName: true, city: true, tipUrl: true, reviewUrl: true }).partial();

export const GlossaryKind = z.enum(['place', 'person', 'art', 'other']);
export const GlossaryTermInputSchema = z.object({
  term: z.string().trim().min(1).max(80),          // en español, tal como lo dice el guía
  kind: GlossaryKind.default('other'),
  translations: z.partialRecord(TargetLangSchema, z.string().trim().min(1).max(120)).default({}),
  // vacío para un idioma = mantener el término tal cual
});
export const GlossaryTermSchema = GlossaryTermInputSchema.extend({ id: z.string() });

export const VoiceMapSchema = z.partialRecord(TargetLangSchema, z.string().min(1));
export const TourStatus = z.enum(['draft', 'ready', 'archived']);
export const TourCreateSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  city: z.string().trim().max(60).default('Oviedo'),
  targetLangs: z.array(TargetLangSchema).min(1).max(LIMITS.maxTargetLangsPerSession),
  voices: VoiceMapSchema.default({}),
  saveTranscript: z.boolean().default(false),
});
export const TourUpdateSchema = TourCreateSchema.partial().extend({ status: TourStatus.optional() });
export const TourSchema = TourCreateSchema.extend({
  id: z.string(), status: TourStatus, glossaryCount: z.number().int(),
  lastSessionAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
});
export const TourDetailSchema = TourSchema.extend({ glossary: z.array(GlossaryTermSchema) });

export const SessionState = z.enum(['scheduled', 'starting', 'live', 'paused', 'ending', 'ended', 'failed']);
export const SessionCreateSchema = z.object({
  isDemo: z.boolean().default(false),
  customJoinCode: JoinCodeSchema.optional(), // solo plan demo (p. ej. "OVIEDO")
});
export const SessionCreatedSchema = z.object({
  sessionId: SessionIdSchema, joinCode: JoinCodeSchema, joinUrl: z.url(),
  projectorUrl: z.url(), qrSvgUrl: z.url(), state: SessionState,
});
export const LiveKitCredentialsSchema = z.object({
  serverUrl: z.url(), token: z.string(), roomName: z.string(), identity: z.string(),
  expiresAt: z.iso.datetime(),
});
export const SessionStartedSchema = z.object({ state: SessionState, guide: LiveKitCredentialsSchema });

export const JoinInfoSchema = z.object({
  sessionId: SessionIdSchema, joinCode: JoinCodeSchema, state: SessionState,
  tour: z.object({ title: z.string(), city: z.string(), guideName: z.string() }),
  langs: z.array(LangSchema),      // incluye 'es' siempre (voz original)
  tipUrl: z.url().nullable(), reviewUrl: z.url().nullable(),
});
export const ListenerTokenRequestSchema = z.object({
  anonId: z.string().regex(/^[a-z0-9]{16}$/), // generado y guardado en localStorage
  lang: LangSchema,
});

export const FeedbackCreateSchema = z.object({
  lang: LangSchema, rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

export const LangSummarySchema = z.object({
  listenersPeak: z.number().int(), lagP50Ms: z.number().int(), lagP95Ms: z.number().int(),
  lagMaxMs: z.number().int(), segments: z.number().int(), droppedSegments: z.number().int(),
  ttsSeconds: z.number(), flags: z.number().int(),
});
export const SessionSummarySchema = z.object({
  sessionId: SessionIdSchema, tourTitle: z.string(), state: SessionState,
  startedAt: z.iso.datetime().nullable(), endedAt: z.iso.datetime().nullable(),
  durationSec: z.number().int(), speakingSec: z.number().int(),
  sourceListenersPeak: z.number().int(),
  langs: z.partialRecord(TargetLangSchema, LangSummarySchema),
  costUsd: z.number(), feedback: z.object({ count: z.number().int(), avg: z.number().nullable(),
    comments: z.array(z.object({ lang: LangSchema, rating: z.number().int(), comment: z.string() })) }),
});
```

**Tokens de LiveKit** (`src/server/livekit.ts`, Agente A), con `livekit-server-sdk`:

| Rol | Identidad | TTL | Grants | Atributos |
| --- | --- | --- | --- | --- |
| Guía | `guide_{userId}` | 6 h | `roomJoin`, `canPublish` (solo fuente micrófono), `canSubscribe`, `canPublishData` | `role=guide` |
| Traductor | `translator` | 6 h | `roomJoin`, `canPublish`, `canSubscribe`, `canPublishData`, `hidden: false` | `role=translator` |
| Oyente | `listener_{anonId}` | 4 h | `roomJoin`, `canPublish: false`, `canSubscribe`, `canPublishData` (solo para `flag`), `canUpdateOwnMetadata` (cambiar `lang`) | `role=listener`, `lang=<lang>` |
| Proyector | `projector_{nonce}` | 4 h | `roomJoin`, `canSubscribe`, `canPublish: false`, `canPublishData: false`, `hidden: true` | `role=projector` |

La sala se crea con `RoomServiceClient.createRoom({ name, maxParticipants: 150, emptyTimeout: 600 })` en `start`.

### 6.3 API interna del worker (apps/translator)

Base: `WORKER_URL` (p. ej. `https://radioguia-translator.fly.dev`). Cabecera `Authorization: Bearer ${WORKER_SHARED_SECRET}` en todo salvo `/healthz`.

| Método y ruta | Request | Response |
| --- | --- | --- |
| `GET /healthz` | — | `{ ok: true, version, sessions: number, uptimeSec }` |
| `GET /metrics` | — | texto Prometheus |
| `POST /v1/sessions/:sessionId/start` | `StartSessionRequest` | 202 `{ state: 'starting' \| 'live' }` (idempotente: si ya existe, devuelve su estado) |
| `POST /v1/sessions/:sessionId/stop` | `{ reason: 'guide_ended' \| 'admin' \| 'timeout' }` | 202 `{ state: 'ending' }` |
| `GET /v1/sessions/:sessionId/stats` | — | `StatusEvent` actual |
| `POST /v1/sessions/:sessionId/prewarm` | — | 202 (abre conexiones a Soniox y TTS sin esperar audio; usado en modo demo) |

```ts
// packages/contracts/src/worker.ts
import { z } from 'zod';
import { SessionIdSchema, TargetLangSchema, LIMITS } from './constants';
import { GlossaryTermSchema, VoiceMapSchema } from './api';

export const EngineSchema = z.enum(['soniox-cascade', 'gemini-live', 'mock']);
export const TtsProviderSchema = z.enum(['soniox', 'cartesia', 'mock']);

export const StartSessionRequestSchema = z.object({
  sessionId: SessionIdSchema,
  roomName: z.string(),
  livekit: z.object({ serverUrl: z.url(), token: z.string() }),   // token del rol translator
  sourceLang: z.literal('es'),
  targetLangs: z.array(TargetLangSchema).min(1).max(LIMITS.maxTargetLangsPerSession),
  glossary: z.array(GlossaryTermSchema).max(LIMITS.maxGlossaryTerms),
  tourContext: z.object({ title: z.string(), description: z.string(), city: z.string() }),
  voices: VoiceMapSchema,
  engine: EngineSchema.default('soniox-cascade'),
  ttsProvider: TtsProviderSchema.default('soniox'),
  limits: z.object({
    maxDurationMin: z.number().int().max(LIMITS.maxSessionMinutes),
    lazyTts: z.boolean(),                   // false en demo
    captionsOnly: z.boolean().default(false), // cuota agotada
  }),
  isDemo: z.boolean(),
  callback: z.object({ baseUrl: z.url(), token: z.string() }), // INTERNAL_CALLBACK_SECRET
});

export const MetricsBucketSchema = z.object({
  lang: TargetLangSchema, fromMs: z.number(), toMs: z.number(),
  lagP50Ms: z.number().int(), lagP95Ms: z.number().int(), lagMaxMs: z.number().int(),
  queueMaxMs: z.number().int(), speedAvg: z.number(),
  segments: z.number().int(), droppedSegments: z.number().int(),
  ttsSeconds: z.number(), sttSeconds: z.number(), listenersMax: z.number().int(), flags: z.number().int(),
});
export const MetricsBatchSchema = z.object({ sessionId: SessionIdSchema, buckets: z.array(MetricsBucketSchema) });
export const WorkerSummarySchema = z.object({
  sessionId: SessionIdSchema, endedReason: z.enum(['guide_ended', 'admin', 'timeout', 'guide_timeout', 'error']),
  durationSec: z.number().int(), speakingSec: z.number().int(), costUsd: z.number(),
  sourceListenersPeak: z.number().int(),
  langs: z.partialRecord(TargetLangSchema, z.object({
    listenersPeak: z.number().int(), lagP50Ms: z.number().int(), lagP95Ms: z.number().int(),
    lagMaxMs: z.number().int(), segments: z.number().int(), droppedSegments: z.number().int(),
    ttsSeconds: z.number(), flags: z.number().int(),
  })),
  transcript: z.array(z.object({ seq: z.number().int(), lang: z.string(), text: z.string(), atMs: z.number() }))
    .optional(), // solo si saveTranscript
});
```

Envío de métricas: el worker manda un `MetricsBatch` cada 10 s y un `WorkerSummary` al terminar. Si la llamada falla, reintenta 3 veces con espera exponencial y descarta (las métricas no bloquean la sesión).

### 6.4 Eventos en tiempo real (mensajes de datos LiveKit)

Transporte: `localParticipant.publishData(bytes, { reliable: true, topic })` con JSON UTF-8. Tamaño máximo por mensaje: 15 KB (los subtítulos se recortan a `captionMaxChars`). Todos los receptores validan con Zod y **descartan en silencio** lo que no valida (y lo registran en consola en desarrollo).

```ts
// packages/contracts/src/realtime.ts
import { z } from 'zod';
import { LangSchema, TargetLangSchema, SessionIdSchema, LIMITS } from './constants';

/**
 * Subtítulo. Para cada idioma hay una secuencia `seq` creciente.
 * - kind 'partial': texto provisional del segmento abierto `seq`; cada nuevo parcial REEMPLAZA al anterior con el mismo seq.
 * - kind 'final': texto definitivo del segmento `seq`; no vuelve a cambiar. El siguiente parcial usa seq+1.
 * Tiempos en epoch ms del reloj del WORKER (ver RPC ping para sincronizar).
 */
export const CaptionEventSchema = z.object({
  v: z.literal(1), type: z.literal('caption'), sessionId: SessionIdSchema,
  lang: LangSchema, seq: z.number().int().nonnegative(),
  kind: z.enum(['partial', 'final']),
  text: z.string().max(LIMITS.captionMaxChars),
  srcStartMs: z.number().optional(),   // cuando el guía empezó a decir lo que cubre este segmento
  srcEndMs: z.number().optional(),     // cuando terminó
  emittedAtMs: z.number(),
  audio: z.object({                    // solo en finales de idiomas destino con TTS
    plannedStartMs: z.number(),        // estimación de cuándo empieza a sonar en el worker
    durationMs: z.number().int(),
    speed: z.number().min(0.6).max(1.5),
    skipped: z.boolean(),              // true si se descartó por ponerse al día (solo subtítulo)
  }).optional(),
});

export const LangModeSchema = z.enum(['normal', 'catchup', 'captions_only', 'degraded', 'off']);
export const LangStatusSchema = z.object({
  listeners: z.number().int(), ttsActive: z.boolean(), mode: LangModeSchema,
  lagMs: z.number().int(),     // retraso del último segmento reproducido
  lagP50Ms: z.number().int(), lagP95Ms: z.number().int(), // ventana móvil de 60 s
  queueMs: z.number().int(),   // audio pendiente de sonar en el worker
  speed: z.number(),           // velocidad actual del TTS
  speaking: z.boolean(),       // queueMs > 0 → "traducción sonando"
});
export const StatusEventSchema = z.object({
  v: z.literal(1), type: z.literal('status'), sessionId: SessionIdSchema, atMs: z.number(),
  state: z.enum(['starting', 'live', 'paused', 'ending', 'ended', 'error']),
  endedReason: z.string().optional(),
  guide: z.object({ connected: z.boolean(), micPublished: z.boolean(), speaking: z.boolean() }),
  sourceListeners: z.number().int(),            // oyentes en español
  langs: z.partialRecord(TargetLangSchema, LangStatusSchema),
  alert: z.enum(['none', 'lag_high', 'guide_lost', 'engine_error']).default('none'),
  elapsedSec: z.number().int(), speakingSec: z.number().int(),
  costUsd: z.number(),                          // acumulado, para el proyector
  flagsTotal: z.number().int(),
});

export const ControlCommandSchema = z.object({
  v: z.literal(1), type: z.literal('control'),
  action: z.enum(['pause', 'resume', 'flush']), atMs: z.number(),
});

export const FlagEventSchema = z.object({
  v: z.literal(1), type: z.literal('flag'), lang: TargetLangSchema, seq: z.number().int(),
  reason: z.enum(['not_understood', 'wrong_name']),
});

export const RealtimeMessageSchema = z.discriminatedUnion('type', [
  CaptionEventSchema, StatusEventSchema, ControlCommandSchema, FlagEventSchema,
]);
```

**Quién publica y quién escucha:**

| Tema | Emisor | Destino | Frecuencia |
| --- | --- | --- | --- |
| `rg.caption.v1` | translator | todos | parciales: como máximo 8 por segundo por idioma (*throttle* 120 ms); finales: al cerrar cada segmento |
| `rg.status.v1` | translator | todos | 1 Hz, y además inmediatamente al cambiar `state` o `alert` |
| `rg.control.v1` | guía | `destinationIdentities: ['translator']` | al pulsar |
| `rg.flag.v1` | oyente | `destinationIdentities: ['translator']` | al pulsar; máximo 1 cada 5 s por oyente (cliente) |

Los oyentes deben filtrar en el cliente los subtítulos de su idioma (todos reciben todos, son pocos bytes; la simplicidad compensa). El atributo `lang` del oyente se actualiza con `room.localParticipant.setAttributes({ lang })` al cambiar de idioma; el worker escucha `ParticipantAttributesChanged` para contar oyentes y activar el TTS perezoso.

### 6.5 RPC (LiveKit RPC)

```ts
// packages/contracts/src/rpc.ts
import { z } from 'zod';
import { LangSchema, LIMITS } from './constants';
import { CaptionEventSchema } from './realtime';

export const BackfillRequestSchema = z.object({ lang: LangSchema, sinceSeq: z.number().int().min(-1) });
export const BackfillResponseSchema = z.object({
  captions: z.array(CaptionEventSchema).max(LIMITS.backfillMaxSegments), // solo finales, en orden
});
export const PingResponseSchema = z.object({ workerNowMs: z.number() });
```

Uso: `room.localParticipant.performRpc({ destinationIdentity: 'translator', method: RPC.backfill, payload: JSON.stringify(req), responseTimeout: 3000 })`. Sincronía de reloj: el cliente hace 5 `rg.ping` al conectar, se queda con la muestra de menor RTT y calcula `offset = workerNowMs - (t0 + rtt/2)`.

### 6.6 Pistas de audio

| Pista | Publicada por | Formato | Opciones |
| --- | --- | --- | --- |
| `guide-mic` | guía (`livekit-client`) | Opus mono 48 kHz | `createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 })`, publicar con `dtx: true`, `red: true`, `audioPreset: AudioPresets.speech` |
| `tr-{lang}` | translator (`rtc-node`) | `AudioSource(48000, 1)` → Opus mono | `TrackSource.SOURCE_MICROPHONE`; una `AudioSource` por idioma; tramas de 10 ms (480 muestras) |

### 6.7 Formato interno de segmentos (paquete `pipeline`, no viaja por red)

```ts
// packages/pipeline/src/types.ts — contrato interno de C, documentado aquí para tests
export interface SourceToken { text: string; startMs: number; endMs: number; isFinal: boolean; } // ms relativos al inicio del flujo
export interface TranslationToken { text: string; isFinal: boolean; }
export interface SpeakableSegment {
  lang: TargetLang; seq: number; text: string;
  srcStartWallMs: number; srcEndWallMs: number;   // pasados a reloj de pared
  createdAtMs: number; flushReason: 'sentence' | 'clause' | 'length' | 'silence' | 'endpoint' | 'flush';
}
export interface PlannedSegment extends SpeakableSegment {
  speed: number; condensed: boolean; skipped: boolean;
  enqueuedAtMs: number; plannedStartMs: number; durationMs?: number;
}
```

---

## 7. Modelo de datos

Postgres (Neon) con Drizzle. Las tablas de Better Auth (`user`, `session`, `account`, `verification`) las genera `npx auth@latest generate`; el resto lo define el Agente A en `packages/db/src/schema.ts`. Identificadores de aplicación: `nanoid(12)` en minúsculas y dígitos. Fechas `timestamptz`.

```mermaid
erDiagram
  user ||--|| guide_profile : tiene
  user ||--o{ tour : crea
  tour ||--o{ glossary_term : contiene
  tour ||--o{ broadcast_session : emite
  broadcast_session ||--o{ session_metric : mide
  broadcast_session ||--o{ feedback : recibe
  broadcast_session ||--o{ transcript_segment : "guarda (opt-in)"
  user ||--o{ usage_month : consume
```

| Tabla | Columnas | Índices y reglas |
| --- | --- | --- |
| `guide_profile` | `user_id` PK FK→user, `display_name` text, `city` text, `tip_url` text null, `review_url` text null, `plan` text (`free`,`guia`,`empresa`,`evento`,`demo`) default `guia`, `created_at` | — |
| `tour` | `id` PK, `owner_id` FK→user, `title`, `description`, `city`, `source_lang` default `'es'`, `target_langs` text[], `voices` jsonb, `save_transcript` bool default false, `status` (`draft`,`ready`,`archived`), `created_at`, `updated_at` | idx (`owner_id`, `status`) |
| `glossary_term` | `id` PK, `tour_id` FK→tour ON DELETE CASCADE, `term` text, `term_norm` text (minúsculas, sin tildes), `kind`, `translations` jsonb (`{ "en": "...", ... }`), `created_at` | UNIQUE (`tour_id`, `term_norm`); máx. 200 por tour (validado en API) |
| `broadcast_session` | `id` PK, `tour_id` FK, `owner_id` FK, `join_code` char(6), `room_name`, `state` (§6.2 `SessionState`), `target_langs` text[] (copia al crear), `is_demo` bool, `projector_key_hash` text (SHA-256), `started_at`, `ended_at`, `ended_reason`, `summary` jsonb, `created_at` | UNIQUE (`join_code`) **parcial** `WHERE state IN ('scheduled','starting','live','paused')`; idx (`tour_id`, `created_at desc`) |
| `session_metric` | `id` bigserial PK, `session_id` FK, `lang`, `from_ms`, `to_ms`, `lag_p50_ms`, `lag_p95_ms`, `lag_max_ms`, `queue_max_ms`, `speed_avg`, `segments`, `dropped_segments`, `tts_seconds`, `stt_seconds`, `listeners_max`, `flags` | idx (`session_id`, `lang`, `from_ms`) |
| `feedback` | `id` PK, `session_id` FK, `lang`, `rating` smallint 1–5, `comment` text null, `created_at` | sin IP ni identificador del oyente |
| `transcript_segment` | `id` bigserial, `session_id` FK, `seq`, `lang`, `text`, `at_ms` | solo si `tour.save_transcript`; borrado automático a los 30 días |
| `usage_month` | `user_id` FK, `month` char(7) `YYYY-MM`, `translation_minutes` numeric | PK (`user_id`, `month`) |

**Cuotas por plan** (`src/server/quotas.ts`): `free` 0 min de traducción (solo audio, 15 oyentes), `guia` 300 min-idioma/mes y 3 idiomas, `empresa` 1 200 min-idioma/mes y 5 idiomas, `evento` sin límite durante 24 h, `demo` sin límite y 4 idiomas. Un "minuto-idioma" es un minuto de sesión en directo por idioma destino con TTS activo. Al superar la cuota, la sesión sigue en `captionsOnly`.

**Seed** (`pnpm db:seed`): usuario `demo@radioguia.test` (contraseña desde `SEED_DEMO_PASSWORD`, nunca en el repo), plan `demo`, tour "Visita a la Catedral de Oviedo" con `en`, `fr`, `de` y el glosario de §8.3.

**Privacidad:** no hay tabla de oyentes ni de audio. Los recuentos de oyentes llegan agregados en `session_metric`.

## 8. Pipeline de IA en detalle

Dueño: **Agente C**. La lógica de decisión (segmentar, elegir velocidad, descartar, contar coste) vive en `packages/pipeline` como funciones puras con reloj inyectable (`now: () => number`), para poder probarla con tiempo simulado. `apps/translator` solo hace E/S.

### 8.1 Visión por sesión

Por cada sesión activa, `TourSession` mantiene:

| Elemento | Cantidad | Detalle |
| --- | --- | --- |
| Conexión LiveKit | 1 | identidad `translator` |
| Entrada de audio | 1 | `AudioStream` de la pista `guide-mic` |
| Flujos Soniox STT | 1 + N | `es` (solo transcripción, fuente de los subtítulos en español y del reloj de habla) + uno por idioma destino con `translation: { type: 'one_way', target_language: <lang> }` |
| Segmentador | N | uno por idioma destino |
| Controlador de retraso | N | uno por idioma destino |
| Conexión TTS | 1 por idioma con TTS activo | WebSocket de Soniox TTS; un *stream* por segmento |
| `AudioSource` + pista `tr-{lang}` | N | se publican todas al arrancar (silencio si no hay TTS) para que la suscripción del oyente sea inmediata |
| *Ring buffer* de subtítulos | 1 + N | últimos 50 finales por idioma, para el RPC `backfill` |

**Por qué N flujos de STT y no uno:** Soniox devuelve la traducción a **un** idioma destino por flujo (`one_way`). Cada flujo cuesta ≈ 0,12 $/h con la traducción incluida, así que 4 flujos para 3 idiomas cuestan ≈ 0,48 $/h. La alternativa (un STT + un LLM de traducción por idioma) añade un proveedor, más retraso (hay que esperar a frases completas) y pierde el glosario nativo de traducción.

### 8.2 Ingesta de audio

1. Al publicarse `guide-mic`, el worker se suscribe y crea `new AudioStream(track, …)` pidiendo **16 kHz mono** si la API lo permite; si no, recibe 48 kHz y re-muestrea con `AudioResampler` de `rtc-node` (calidad `MEDIUM`).
2. Agrupa en trozos de **40 ms** (640 muestras, 1 280 bytes `pcm_s16le`) y escribe el mismo trozo en los 1 + N flujos de Soniox (`audio_format: 'pcm_s16le'`, `sample_rate: 16000`, `num_channels: 1`).
3. Guarda `streamStartWallMs` = hora de pared en que envió la primera muestra de cada flujo. Como se envía en tiempo real, `wall(t) = streamStartWallMs + t + UPLINK_MS`, con `UPLINK_MS = 120` (estimación fija del trayecto guía → SFU → worker; C la mide en el ensayo y la ajusta en `.env`).
4. Si el guía silencia el micro o se cae la pista, se llama a `session.pause()` del SDK (envía *keepalive* cada 5 s; el *idle timeout* de Soniox es 20 s por defecto). Al volver, `session.resume()`.
5. Voz del guía detectada: VAD simple por energía (RMS > −45 dBFS durante 200 ms) → `status.guide.speaking`. Solo para la UI; la segmentación usa los tokens de Soniox.

### 8.3 Configuración de Soniox y glosario

Configuración de cada flujo destino (`es` igual pero sin `translation` ni `translation_terms`):

```jsonc
{
  "model": "stt-rt-v6",
  "audio_format": "pcm_s16le", "sample_rate": 16000, "num_channels": 1,
  "language_hints": ["es"],
  "enable_endpoint_detection": true,
  "max_endpoint_delay_ms": 1000,          // rango 500–3000; 1000 equilibra cortes y retraso
  "client_reference_id": "rg_<sessionId>_<lang>",
  "translation": { "type": "one_way", "target_language": "en" },
  "context": {
    "general": [
      { "key": "domain", "value": "Visita guiada turística a pie" },
      { "key": "city", "value": "Oviedo, Asturias, España" },
      { "key": "topic", "value": "<tour.title>" }
    ],
    "text": "<tour.description>",
    "terms": ["Santullano", "Santa María del Naranco", "Cámara Santa", "..."],
    "translation_terms": [
      { "source": "Cámara Santa", "target": "Holy Chamber" },
      { "source": "Santullano", "target": "Santullano" }   // "dejar igual" se envía como source = target
    ]
  }
}
```

- La clave de API va en la cabecera de la conexión (el campo `api_key` en el mensaje de inicio está obsoleto y se rechazará desde el 15/01/2027).
- `terms` mejora la transcripción de nombres propios; `translation_terms` fija su traducción por idioma.
- Si el guía cambia el glosario con la sesión en directo, se aplica en la siguiente sesión (no se reabren flujos en caliente).

**Glosario del *seed* de Oviedo** (`fixtures/glossary/oviedo.json`; vacío = igual):

| Término (es) | Tipo | en | fr | de |
| --- | --- | --- | --- | --- |
| Catedral de San Salvador | place | Cathedral of San Salvador | cathédrale San Salvador | Kathedrale San Salvador |
| Cámara Santa | place | Holy Chamber | Chambre sainte | Heilige Kammer |
| Cruz de los Ángeles | art | Cross of the Angels | Croix des Anges | Engelskreuz |
| Cruz de la Victoria | art | Victory Cross | Croix de la Victoire | Siegeskreuz |
| Santo Sudario | art | Holy Shroud of Oviedo | Suaire d'Oviedo | Schweißtuch von Oviedo |
| Arca Santa | art | Holy Ark | Arche sainte | |
| Alfonso II el Casto | person | Alfonso II the Chaste | Alphonse II le Chaste | Alfons II. der Keusche |
| Ramiro I | person | | | |
| Pelayo | person | | Pélage | |
| prerrománico asturiano | art | Asturian pre-Romanesque | préroman asturien | asturische Vorromanik |
| Santa María del Naranco | place | | | |
| San Miguel de Lillo | place | | | |
| Santullano | place | | | |
| San Julián de los Prados | place | | | |
| monte Naranco | place | Mount Naranco | mont Naranco | Monte Naranco |
| Camino Primitivo | place | | | |
| Camino de Santiago | place | Way of St James | chemin de Saint-Jacques | Jakobsweg |
| Covadonga | place | | | |
| Cimadevilla | place | | | |
| El Fontán | place | | | |
| calle Uría | place | | | |
| Teatro Campoamor | place | Campoamor Theatre | théâtre Campoamor | Campoamor-Theater |
| Vetusta | other | | | |

### 8.4 Segmentación: de tokens a "trozos pronunciables"

Cada flujo destino devuelve tokens `original` (español, con `start_ms`/`end_ms`) y `translation` (sin tiempos), que llegan por trozos **antes de que termine la frase**, y no están alineados 1 a 1. El segmentador de cada idioma mantiene:

- `finalText`: tokens de traducción finales aún no enviados a TTS.
- `partialText`: tokens de traducción no finales (se reemplazan en cada respuesta; solo para subtítulos).
- `srcSpan`: `[min start_ms, max end_ms]` de los tokens `original` **finales** recibidos desde el último corte.

**Reglas de corte** (se evalúan en cada respuesta y en un temporizador de 100 ms; la primera que se cumpla corta):

| # | Regla | Umbral | `flushReason` |
| --- | --- | --- | --- |
| 1 | `finalText` termina en `.` `!` `?` `…` (o `¿¡` cerrados) | — | `sentence` |
| 2 | Token final de fin de turno (`<end>`) de la detección de *endpoint* | — | `endpoint` |
| 3 | `finalText` termina en `,` `;` `:` y tiene ≥ 40 caracteres | 40 | `clause` |
| 4 | `finalText` supera 120 caracteres → cortar en el último espacio | 120 | `length` |
| 5 | Sin tokens de traducción finales nuevos durante 700 ms y `finalText` no vacío | 700 ms | `silence` |
| 6 | Comando `flush` del guía, `pause` o fin de sesión | — | `flush` |

Al cortar se crea un `SpeakableSegment` con `srcStartWallMs = wall(srcSpan.start)` y `srcEndWallMs = wall(srcSpan.end)`, se emite el subtítulo `final`, y se pasa al controlador de retraso. Texto de menos de 2 caracteres alfanuméricos se descarta (ruido). Los parciales emiten `caption` `partial` con el `seq` abierto (máx. cada 120 ms).

El flujo `es` emite subtítulos en español con las mismas reglas, pero sin TTS (los hispanohablantes oyen la voz real).

### 8.5 Gestión de la cola y del retraso (riesgo 1)

**Problema:** la traducción espera a tener contexto y la voz traducida puede durar más que la original (el alemán, sobre todo). En un monólogo largo, si cada segmento llega un poco tarde y dura un poco más, la cola crece sin límite.

**Definición de retraso** (la métrica que se optimiza y se muestra):

```
lag_k = playStartWall_k − srcEndWall_k
playStartWall_k = enqueuedAt_k + queuedAudioAt_k + ttsTtfb_k
```

Es el tiempo entre que el guía termina de decir un trozo y el oyente empieza a oír su traducción (más ~0,15 s de red hasta el oyente, que se suma en los informes como constante). `queuedAudioAt_k` es `AudioSource.queuedDuration` más la duración estimada de los segmentos ya encolados que aún no han empezado a sonar.

**Retraso previsto** al encolar un segmento: `predicted = (now − srcEndWall_k) + queuedAudio + ttsTtfbEma`, con `ttsTtfbEma` = media móvil exponencial (α = 0,3) del tiempo hasta el primer audio del TTS.

**Política del controlador** (por idioma, evaluada al encolar cada segmento; con **histéresis**: para bajar de nivel hay que quedar 500 ms por debajo del umbral inferior durante 2 segmentos seguidos):

| Nivel | Retraso previsto | Velocidad TTS | Silencios | Condensación | Modo publicado |
| --- | --- | --- | --- | --- | --- |
| N0 | < 2 000 ms | 1,00 | normales | no | `normal` |
| N1 | 2 000–3 000 ms | 1,10 | recorte en el worker de silencios iniciales y finales > 80 ms (y `reduce_silence` si la API de Soniox lo ofrece) | no | `normal` |
| N2 | 3 000–4 500 ms | 1,20 | recorte agresivo (máx. 40 ms entre segmentos) | ligera (reglas) | `catchup` |
| N3 | 4 500–7 000 ms | 1,30 (máximo de Soniox) | recorte agresivo | ligera (reglas) | `catchup` + alerta al guía si dura > 3 s |
| N4 | > 7 000 ms | — | — | — | **Resincronizar:** se vacía la cola (`AudioSource.clearQueue()`), los segmentos pendientes se marcan `skipped` (su subtítulo sí se muestra) y se sintetiza solo el segmento más reciente a 1,15. Se publica `caption.audio.skipped = true`. |

- **Condensación ligera por reglas** (`packages/pipeline/src/condense.ts`): elimina muletillas al inicio del segmento por idioma (`en`: "well", "so", "you know", "okay so"; `fr`: "alors", "donc", "bon", "euh"; `de`: "also", "na ja", "äh"; `it`: "allora", "dunque", "ehm"; `pt`: "então", "pois", "bem"), repeticiones inmediatas de palabras ("the the") y frases de relleno entre comas ("como os decía" traducido). Nunca toca cifras, fechas ni términos del glosario. Se mide el ahorro de caracteres en las métricas.
- **Condensación con LLM** (P2, *flag* `CONDENSE_LLM=on`, apagado en la demo): no se implementa hasta que M3 esté cerrado.
- **Aviso al guía:** si cualquier idioma está en N3 más de 3 s, `status.alert = 'lag_high'`; la consola muestra "Haz una pausa breve". Se apaga al bajar a N1.
- **Indicador "traducción sonando":** `status.langs[x].speaking = queueMs > 0`. El guía puede esperar a que se apague antes de seguir (como sugiere el plan de empresa).
- **Paralelismo del TTS:** se sintetiza el segmento k+1 mientras suena el k (máximo 2 síntesis en vuelo por idioma) para que el TTFB no se sume a cada segmento. El audio se encola estrictamente en orden de `seq`.

**Objetivo medible (criterio de aceptación de M2):** con `fixtures/audio/monologo-es-3min.wav` (3 minutos de habla continua, densa, sin pausas de más de 1 s), 3 idiomas (`en`, `fr`, `de`) y 30 oyentes simulados:

| Métrica (por idioma) | Objetivo |
| --- | --- |
| Retraso p50 | < 2 000 ms |
| Retraso p95 | **< 3 000 ms** |
| Retraso máximo | < 6 000 ms (ninguna resincronización N4) |
| Segmentos descartados | < 3 % |
| Velocidad media | ≤ 1,15 |
| Voz original (español) hasta el oyente | < 500 ms |

Si el p95 no se cumple el domingo 29 por la noche, C prueba en este orden y registra cada intento en `docs/DECISIONS.md`: (1) `max_endpoint_delay_ms` 800 → 600; (2) regla 3 con 30 caracteres; (3) regla 5 con 500 ms; (4) TTS Cartesia como *fallback* (TTFB menor); (5) motor Gemini Live (P2). Si nada lo consigue, se mantiene la configuración con mejor p95 y se ajusta el texto de la demo a frases más cortas.

**Presupuesto de retraso** (estimación a validar con `pnpm latency`):

| Tramo | Estimado |
| --- | --- |
| Guía → SFU → worker | 80–150 ms |
| Soniox: del final de una palabra al trozo de traducción | 500–1 200 ms |
| Espera del segmentador (reglas 3–5) | 0–700 ms |
| TTS: primer audio | 150–300 ms |
| Worker → SFU → oyente (búfer de *jitter* incluido) | 100–250 ms |
| **Total p50 previsto** | **≈ 1,5–2,2 s** |

### 8.6 Síntesis de voz (TTS)

- **Soniox TTS** por WebSocket (`wss://tts-rt.soniox.com/tts-websocket`, o el endpoint UE), modelo `tts-rt-v2`, una conexión por idioma activo, un *stream* por segmento con su `speed` (0,7–1,3). Salida pedida: PCM `s16le` mono a 24 000 Hz (comprobar los formatos admitidos en la referencia de la API de TTS); re-muestreo a 48 kHz con `AudioResampler` y empuje a `AudioSource.captureFrame` en tramas de 10 ms.
- **Voz por defecto:** la misma voz para todos los idiomas (cada voz habla todos los idiomas); C elige en el ensayo del sábado la que mejor suene en `en`, `fr` y `de` y la fija en `DEFAULT_TTS_VOICE`. El guía puede elegir otra por idioma (`tour.voices`).
- **Fallback Cartesia** (`TTS_PROVIDER=cartesia`): Sonic 3 por WebSocket, `speed` 0,6–1,5; mismas interfaces (`TtsEngine.synthesize(segment, speed): AsyncIterable<Int16Array>`).
- **Errores de TTS:** reintento inmediato del segmento una vez; si falla otra vez o la conexión cae, el idioma pasa a `degraded` (los oyentes oyen automáticamente la voz original y siguen los subtítulos) y se reintenta la conexión con espera 1, 2, 4, 8 s… hasta 60 s. Al recuperar, vuelve a `normal` sin intervención.

### 8.7 Errores de Soniox STT y su tratamiento

| Código | Causa | Acción del worker |
| --- | --- | --- |
| 408 | *Idle timeout* | Debería no pasar (keepalive). Reabrir flujo y seguir. |
| 413 | Duración máxima del flujo (300 min) | Rotar el flujo **antes**: a los 235 min se abre uno nuevo en paralelo y se cambia en el siguiente corte de segmento. |
| 429 | Límite de flujos concurrentes | Registrar `engine_error`; si es un idioma destino, ese idioma pasa a `degraded`. Los humanos revisan los límites de la cuenta antes del jueves. |
| 402 | Saldo agotado | Todos los idiomas a `degraded`, `status.alert = 'engine_error'`. |
| 5xx/503 | Servicio | Reintento con espera 0,5, 1, 2, 4 s; si el flujo `es` cae, los subtítulos en español se detienen pero la voz original sigue. |

### 8.8 Métricas

Expuestas en `/metrics` (Prometheus) y agregadas en cubos de 10 s para `MetricsBatch`:

| Métrica | Tipo | Etiquetas |
| --- | --- | --- |
| `rg_lag_ms` | histograma (cubos 250…10 000) | `lang` |
| `rg_queue_ms` | gauge | `lang` |
| `rg_tts_ttfb_ms` | histograma | `lang`, `provider` |
| `rg_stt_token_latency_ms` (de `end_ms` del token original a su recepción) | histograma | `stream` |
| `rg_segments_total`, `rg_segments_skipped_total` | contador | `lang`, `flush_reason` |
| `rg_speed` | gauge | `lang` |
| `rg_listeners` | gauge | `lang` |
| `rg_engine_errors_total` | contador | `engine`, `code` |
| `rg_cost_usd_total` | contador | `component` |

Además, `tools/latency` lee los eventos `caption` con `audio` de la sala y calcula p50/p95/máx por idioma, y lo imprime como tabla Markdown para pegar en el PR.

### 8.9 Coste por tour y límites (riesgo 6)

Fórmula del contador (`packages/pipeline/src/cost.ts`). El contador que ve el proyector empieza a contar cuando la sesión pasa a `live` con el micro del guía publicado; el coste del precalentado se registra aparte en las métricas (≈ 0,8 céntimos por minuto con 4 flujos abiertos):

```
costUsd = Σ_flujos_STT (horas_abiertas × 0,12) + Σ_idiomas (horas_de_audio_TTS_generado × 0,70)
```

**Estimación para un tour típico** (90 min de sesión, el guía habla 60 min, 3 idiomas, cualquier número de oyentes):

| Componente | Cálculo | Coste |
| --- | --- | --- |
| Soniox STT + traducción | 4 flujos × 1,5 h × 0,12 $ | 0,72 $ |
| Soniox TTS | 3 idiomas × ≈ 1 h de audio × 0,70 $ | 2,10 $ |
| **Total IA** | | **≈ 2,8 $ por tour** (≈ 0,03 $ por minuto de sesión) |
| Con TTS Cartesia (*fallback*) | 3 h de audio ≈ 150 000 caracteres × 50 $/M (estimación de caracteres propia) + STT | ≈ 8,2 $ |
| Con Gemini Live Translate (P2) | 3 idiomas × 1,5 h × 2,21 $/h (precio publicado en la comparativa de Soniox; verificar en Google) | ≈ 10 $ |
| LiveKit | Plan Build gratuito para la demo; en producción, minutos de conexión y ancho de banda según plan | — |

Esto mejora la estimación del plan de empresa (4,9 $ por un tour de 60 min hablados): el coste de IA de **una hora hablada por idioma** es ≈ 0,82 $ (0,12 de STT + 0,70 de TTS) más 0,12 $ del flujo en español. Para el plan Guía (5 h de traducción a 2 idiomas): 5 × (0,12 + 2 × 0,82) ≈ 8,8 $ al mes frente a 39 € de cuota. **Dato para el pitch.**

**Límites duros:**

- Máximo 240 min por sesión (corte automático con aviso al guía a los 230).
- TTS perezoso fuera de la demo: un idioma sin oyentes solo cuesta su flujo de STT (0,12 $/h).
- Cierre automático: 10 min sin guía y sin oyentes.
- Cuota mensual por plan (§7): al agotarse, `captionsOnly`.
- Freno global: `AI_DAILY_BUDGET_USD` (por defecto 20). Si el coste acumulado del día en el worker lo supera, las sesiones nuevas arrancan en `captionsOnly` y se registra un error.

---

## 9. Diseño de interfaz

Dueño: **Agente B**. Objetivo: que parezca el producto de una startup de primer nivel, pero con identidad propia, no una plantilla. Antes de empezar, B ejecuta la *skill* `frontend-design` con este apartado como *brief*.

### 9.1 Dirección visual: "Señal sobre piedra"

- **Idea:** la calidez de la piedra arenisca del casco antiguo de Oviedo y la precisión de una señal de radio. Noche cantábrica, piedra cálida y una luz coral de "EN DIRECTO".
- **Motivo gráfico:** anillos concéntricos que se expanden (la señal) y la onda de voz. Aparecen en el botón del micro, en los contadores de oyentes y en la landing. Nada más: un motivo, bien usado.
- **Personalidad:** serena, segura, legible al sol. Grandes márgenes, tipografía generosa, pocos colores con significado.
- **Prohibido:** degradados morados, *glassmorphism* generalizado, emojis en la interfaz, banderas para idiomas, ilustraciones de stock, sombras exageradas, más de dos animaciones simultáneas en pantalla, texto gris claro sobre blanco.

### 9.2 Tokens de diseño (`apps/web/src/styles/tokens.css`, con `@theme` de Tailwind v4)

| Token | Oscuro (por defecto en guía y proyector) | Claro ("modo sol", por defecto en oyente si el sistema está en claro) | Uso |
| --- | --- | --- | --- |
| `--bg` | `#0A1420` | `#F7F3EC` | fondo |
| `--surface` | `#111D2B` | `#FFFFFF` | tarjetas |
| `--surface-2` | `#172636` | `#EFE9DF` | elevación |
| `--line` | `#22344A` | `#DDD4C6` | bordes |
| `--text` | `#EEF2F6` | `#0A1420` | texto |
| `--text-muted` | `#93A4B6` | `#52606E` | secundario (contraste ≥ 4,5:1 verificado) |
| `--signal` | `#FF6B3D` | `#E04E1F` | "EN DIRECTO", acciones principales |
| `--stone` | `#D9C3A0` | `#8A6A3B` | acentos cálidos, títulos de la landing |
| `--ok` | `#5FD39A` | `#127A4A` | retraso verde |
| `--warn` | `#F5B83D` | `#9A6200` | ámbar |
| `--bad` | `#FF5468` | `#C21B33` | rojo |
| `--lang-es` | `#FF8A65` | `#C2471E` | carril español |
| `--lang-en` | `#6CB4FF` | `#1D63B8` | inglés |
| `--lang-fr` | `#C59BFF` | `#6F3FC4` | francés |
| `--lang-de` | `#FFD166` | `#8C6500` | alemán |
| `--lang-it` | `#5BE0B3` | `#0F7C5A` | italiano |
| `--lang-pt` | `#F78FB3` | `#A62D5C` | portugués |

Radios: `--radius-sm 8px`, `--radius 14px`, `--radius-lg 22px`, `--radius-full 999px`. Espaciado en múltiplos de 4. Sombras: solo una (`0 8px 30px rgb(0 0 0 / .25)` en oscuro; `0 6px 24px rgb(10 20 32 / .08)` en claro). Duraciones: `--dur-fast 120ms`, `--dur 220ms`, `--dur-slow 600ms`; *easing* `cubic-bezier(.2,.8,.2,1)`; *springs* de Motion `{ stiffness: 400, damping: 32 }`.

### 9.3 Tipografía

| Rol | Fuente | Por qué | Tamaños |
| --- | --- | --- | --- |
| Display (landing, títulos de tour, proyector) | **Instrument Serif** (Google Fonts, OFL) | Serifa elegante, con carácter, evoca la piedra tallada | 40–96 px, interlineado 1,05 |
| UI y subtítulos | **Atkinson Hyperlegible Next** (Google Fonts, diseñada para máxima legibilidad) | Subtítulos legibles al sol y para baja visión; historia de accesibilidad para el pitch | Cuerpo 16/24; subtítulo móvil 28/36 (ajustable 22–40); proyector 40/52 |
| Cifras y métricas | **JetBrains Mono** con `font-variant-numeric: tabular-nums` | Los contadores no "bailan" | 13–64 px |

Carga con `next/font/google` (si alguna no está disponible ahí, con `next/font/local` desde los ficheros de Google Fonts en `apps/web/src/fonts`). `font-display: swap`.

### 9.4 Componentes de marca (`src/components/brand`)

| Componente | Descripción | Estados |
| --- | --- | --- |
| `Logo` | Wordmark "Radioguía" en Instrument Serif con la tilde convertida en tres arcos de señal | claro/oscuro, animado al cargar (los arcos se dibujan en 600 ms) |
| `LiveDot` | Punto coral con anillo pulsante (1,6 s) + "EN DIRECTO" | `live`, `paused` (gris, sin pulso), `reconnecting` (ámbar, parpadeo lento) |
| `MicButton` | Botón circular 120 px; anillo exterior = nivel de voz (VU, 60 fps con `requestAnimationFrame`); toque = silenciar | `on`, `muted` (tachado), `disabled`, `error` |
| `SignalRings` | Anillos concéntricos por idioma; el radio crece con el número de oyentes (escala logarítmica) | animan al entrar un oyente (*spring*) |
| `LangChip` | Endónimo + punto de color del idioma + contador opcional | `selected`, `disabled`, `count` |
| `LagMeter` | Barra segmentada de 10 tramos + valor en mono ("1,8 s") con color por umbral (§6.1 `LAG`) | `ok`, `warn`, `bad`, `idle` |
| `SpeakingWave` | Onda pequeña (Agents UI `agent-audio-visualizer-bar` re-coloreado) cuando `speaking` | on/off |
| `CaptionLine` | Línea de subtítulo: palabras nuevas entran con *fade* + 2 px de desplazamiento (120 ms escalonado 20 ms); los parciales en `--text-muted`, los finales en `--text` | `partial`, `final`, `skipped` (en cursiva, con icono de avance rápido) |
| `CaptionStack` | Línea actual + 3 anteriores con opacidad 0,6/0,4/0,25; *auto-scroll* con `layout` de Motion | — |
| `CaptionLane` | Carril del proyector: cabecera con endónimo, `LagMeter`, oyentes; cuerpo con `CaptionStack` | — |
| `QrPanel` | QR SVG + código en mono gigante + URL corta | `hero` (proyector), `sheet` (móvil), `corner` |
| `StatusBanner` | Banner superior con icono y texto, colores por gravedad | `info`, `warn`, `error` |
| `CostTicker` | Número que sube con Magic UI `number-ticker`, formato "3,1 ¢" | — |
| `PocketMode` | Capa negra pura `#000`, solo la línea actual en `#6B7785` a 24 px | — |
| `EmptyState` | Ilustración vectorial propia (arcos + silueta de la catedral en línea) + título + CTA | — |

Primitivas de shadcn a usar: `button`, `card`, `dialog`, `sheet`, `drawer`, `tabs`, `input`, `textarea`, `select`, `switch`, `slider`, `badge`, `tooltip`, `sonner`, `table`, `form`, `skeleton`, `progress`, `toggle-group`, `dropdown-menu`.

### 9.5 Pantallas

**Landing** (`/`): hero con titular en Instrument Serif "Un guía, todos los idiomas, cero aparatos.", subtítulo y dos CTA ("Probar con un tour" y "Ver cómo funciona"). A la derecha, un móvil dibujado en CSS con subtítulos que alternan entre 4 idiomas (animación con `blur-fade`). Secciones: cómo funciona (3 pasos con `animated-beam` entre guía → nube → móviles), "para quién" (4 tarjetas: guía autónomo, empresa, museo, cruceros), comparación de costes (radioguías físicas vs Radioguía), precios (planes del plan de empresa), FAQ, pie. Rendimiento: LCP < 1,5 s en 4G.

**Oyente — entrada** (`/l/[code]`), móvil primero:

```
┌──────────────────────────────┐
│ Radioguía            ● EN DIRECTO │
│                              │
│  Visita a la Catedral        │  ← Instrument Serif 36px
│  de Oviedo                   │
│  con Lucía · Oviedo          │
│                              │
│  Elige tu idioma             │
│  ┌──────────┐ ┌──────────┐   │
│  │● English │ │● Français│   │  ← botones 64px de alto
│  └──────────┘ └──────────┘   │
│  ┌──────────┐ ┌──────────┐   │
│  │● Deutsch │ │● Español │   │
│  └──────────┘ └──────────┘   │
│                              │
│  (icono) Ponte los auriculares│  ← icono lucide, nunca emoji
│  ┌──────────────────────────┐│
│  │   Empezar a escuchar     ││  ← botón coral 56px
│  └──────────────────────────┘│
│  Traducción automática con IA│
│  · No grabamos tu voz        │
└──────────────────────────────┘
```

**Oyente — reproductor** (`/l/[code]/escuchar`):

```
┌──────────────────────────────┐
│ ● EN DIRECTO   English ▾  ◔  │  ← ◔ = indicador de retraso (color)
│                              │
│  …the Holy Chamber, a World  │  ← anteriores, atenuadas
│  Heritage Site, with the     │
│                              │
│  Cross of the Angels and the │  ← actual, 28px, palabra a palabra
│  Victory Cross, the symbol   │
│  of Asturias.▍               │
│                              │
│  ───────────────────────────  │
│  ▶︎ ❚❚   vol ━━━━━○   A− A+     │
│  Voz original de fondo  [ ]  │
│  [ No he entendido ]  [ ☾ ]  │  ← ☾ = modo bolsillo
└──────────────────────────────┘
```

**Guía — consola en directo** (`/app/directo/[id]`): arriba, título del tour, `LiveDot`, tiempo transcurrido y botón "Mostrar QR". Centro, `MicButton` con el número total de oyentes debajo. Debajo, una fila por idioma (`LangChip` + oyentes + `LagMeter` + `SpeakingWave` + modo). Abajo, la última línea en español entendida por el sistema (para detectar nombres mal transcritos) y los botones "Pausar" y "Terminar tour". Usable con una mano; botones ≥ 48 px; todo en una pantalla sin *scroll* en 390×844.

**Proyector** (`/p/[id]`), 1920×1080, oscuro:

```
┌───────────────────────────────────────────────────────────────────────┐
│ Radioguía · Visita a la Catedral de Oviedo        ● EN DIRECTO  01:12 │
├─────────────────┬─────────────────┬─────────────────┬─────────────────┤
│ Español  · 2    │ English · 4     │ Français · 3    │ Deutsch · 2     │
│ voz original    │ ▮▮▮▮▯▯ 1,8 s    │ ▮▮▮▮▯▯ 1,9 s    │ ▮▮▮▮▮▯ 2,3 s    │
│                 │                 │                 │                 │
│ …con la Cruz de │ …with the Cross │ …avec la Croix  │ …mit dem        │
│ los Ángeles y la│ of the Angels   │ des Anges et la │ Engelskreuz und │
│ Cruz de la      │ and the Victory │ Croix de la     │ dem Siegeskreuz,│
│ Victoria,▍      │ Cross,▍         │ Victoire,▍      │ ▍               │
├─────────────────┴─────────────────┴─────────────────┴─────────────────┤
│ 11 oyentes · 3 idiomas · p95 2,4 s       Coste del tour: 3,1 ¢   [QR] │
└───────────────────────────────────────────────────────────────────────┘
```

Estados del proyector: `waiting` (QR al 60 % de alto, título, "Sacad el móvil y escanead", contador de oyentes por idioma animado), `live` (carriles), `summary` (tarjetas grandes con las cifras de `SessionSummary`, entrada escalonada).

**Resto de pantallas del guía:** panel con tarjetas de tours; asistente de 3 pasos con `Stepper` y guardado automático (toast "Guardado"); tabla de glosario editable en línea; comprobación previa (5 filas que pasan a verde con un *check* animado); resumen de sesión con gráficos simples (retraso por idioma en el tiempo: línea SVG propia, sin librería de gráficos).

### 9.6 Animaciones

| Dónde | Qué | Duración |
| --- | --- | --- |
| Entrada de pantalla | *fade* + 8 px hacia arriba, escalonado 40 ms por bloque | 220 ms |
| Palabra nueva de subtítulo | opacidad 0→1 + `translateY(2px→0)` | 120 ms, escalonado 20 ms |
| Paso de parcial a final | color `--text-muted` → `--text` | 220 ms |
| Nuevo oyente | anillo de su idioma crece con *spring* + contador `number-ticker` | ~500 ms |
| QR del proyector a la esquina | `layout` de Motion (FLIP) | 600 ms |
| `LiveDot` | pulso del anillo | 1,6 s en bucle |
| `MicButton` | anillo VU | tiempo real |
| Cambio de idioma | *cross-fade* del bloque de subtítulos | 220 ms |
| Resumen | tarjetas con escalonado 80 ms y `number-ticker` | 1,2 s total |

`prefers-reduced-motion: reduce` → sin desplazamientos ni pulsos; solo cambios de opacidad de ≤ 120 ms. Nunca animar `width/height/top/left`; solo `transform` y `opacity`.

### 9.7 Accesibilidad y modo oscuro

- WCAG 2.2 AA: contraste ≥ 4,5:1 en texto y ≥ 3:1 en componentes; objetivos táctiles ≥ 48×48 px; foco visible (anillo coral de 2 px con separación de 2 px).
- Subtítulos: tamaño ajustable (A−/A+, 22–40 px, se guarda en `localStorage`); opción "alto contraste" (texto blanco sobre negro o negro sobre blanco puro).
- Lectores de pantalla: la zona de subtítulos tiene `aria-live="off"` por defecto (para no saturar) y un interruptor "Leer subtítulos en voz alta" que la cambia a `polite` solo para finales.
- Idioma del documento: `<html lang>` cambia al idioma del oyente.
- Modo oscuro/claro: sigue al sistema (`prefers-color-scheme`) con interruptor manual; guía y proyector oscuros por defecto. Oyente: sistema; el botón "modo sol" fuerza claro de alto contraste para exteriores.
- No depender solo del color: el `LagMeter` muestra cifra y número de tramos; los modos llevan texto.

### 9.8 Lista de revisión visual (B la pasa en cada PR de UI)

1. Las tres capturas (iPhone 15, Pixel 7, 1920×1080) en claro y oscuro, sin desbordes ni texto cortado.
2. Ningún texto de relleno; todos los textos en el idioma correcto.
3. Jerarquía clara: una sola acción principal por pantalla.
4. Estados vacío, cargando y error diseñados (no el texto por defecto del navegador).
5. Contraste verificado con la herramienta de Playwright MCP (`browser_snapshot`) y a ojo al 50 % de brillo.
6. Animaciones solo las de §9.6; probar con `prefers-reduced-motion`.
7. Lighthouse móvil ≥ 90 en rendimiento y 100 en accesibilidad en `/` y `/l/[code]`.
8. Página de entrada del oyente: < 150 KB de JS inicial (las librerías de LiveKit se cargan al pulsar "Empezar a escuchar" con `import()` dinámico).

### 9.9 Tono de los textos

Cercano y breve, de tú en español; en otros idiomas, el registro equivalente (informal en inglés, *vous* en francés, *Sie* en alemán). Frases cortas, sin jerga técnica: "Reconectando…", nunca "ICE restart". B escribe los textos del oyente en `packages/i18n` en los 6 idiomas; un humano con buen nivel revisa inglés, francés y alemán antes del jueves.

---

## 10. Modo demo y plan B

### 10.1 Qué cambia en una sesión de demo (`isDemo = true`)

- Código de acceso fijo elegido por el guía (`OVIEDO`) y URL corta (`/l/OVIEDO`).
- **Precalentado:** al crear la sesión, la web llama a `POST /v1/sessions/:id/prewarm`; el worker abre los 4 flujos de Soniox y las 3 conexiones TTS y sintetiza una frase silenciosa para calentar la conexión. El primer subtítulo no espera a abrir conexiones.
- TTS no perezoso (los 3 idiomas siempre activos).
- Sin cuotas; límite de 60 min.
- El proyector muestra el contador de coste y los p95.
- Máquina de *standby* del worker en Fly.io arrancada (`min_machines_running = 1` más una segunda máquina caliente).

### 10.2 Pantalla del proyector: controles

| Tecla | Acción |
| --- | --- |
| `F` | Pantalla completa |
| `Q` | Alternar QR grande / QR en la esquina |
| `C` | Resaltar el contador de coste durante 6 s |
| `D` | Capa de depuración (estado del worker, retraso por idioma, oyentes, RTT) |
| `S` | Forzar pantalla de resumen |
| `R` | Modo *replay* (§10.3, nivel B2) |

### 10.3 Plan B por niveles

| Nivel | Fallo | Cómo se detecta | Qué hacemos |
| --- | --- | --- | --- |
| B0 | Wifi de la sala lenta o con aislamiento de clientes | Checklist T−30 (prueba con 3 móviles) | Pedir al jurado que use sus datos móviles (la app funciona con 0,03–0,06 Mbit/s por oyente). En el proyector, segunda diapositiva con un QR de unión a la wifi del **router 5G propio** (formato `WIFI:T:WPA;S:Radioguia;P:…;;`). |
| B1 | El portátil del proyector o su red falla | — | Portátil 2 con la misma URL abierta y cable HDMI de reserva. |
| B2 | LiveKit, Soniox o el worker caen durante la demo | Capa `D` en rojo, o el panel del guía en `worker_down` | Tecla `R`: el proyector reproduce la **grabación del ensayo** (audio en inglés por los altavoces + carriles de subtítulos sincronizados desde `fixtures/captions/demo-catedral.json` y `tools/demo-replay`), con la etiqueta visible "Grabación del ensayo". P lo dice en voz alta. Nunca se presenta una grabación como directo. |
| B3 | Todo lo anterior | — | Vídeo de entrega en un USB y en el escritorio del portátil 2. |

### 10.4 Checklist del día (va a `docs/RUNBOOK-DEMO.md`)

- **T−24 h:** saldo de Soniox y límites de concurrencia revisados; plan de LiveKit con minutos suficientes; *deploy* congelado (etiqueta `demo-2026-12-04`); ensayo completo 3 veces seguidas sin fallos.
- **T−60 min:** router 5G encendido y con cobertura; portátiles cargados; micrófono de solapa cargado; móvil del guía con modo avión + wifi del router, brillo al máximo, *wake lock* probado.
- **T−30 min:** `GET /healthz` del worker; sesión de demo creada y precalentada; proyector en `waiting`; prueba con 3 móviles propios (uno por idioma, al menos un iPhone); retraso medido en la capa `D` < 2,5 s.
- **T−5 min:** móviles de prueba propios desconectados (no ocupar plazas); volumen del portátil para B2 preparado; vídeo B3 abierto en segundo plano.

### 10.5 Texto de la demo (guion del guía, ≈ 45 s)

> Bienvenidos a la Catedral de San Salvador de Oviedo. Estamos en el corazón del casco antiguo, al final del Camino Primitivo, el primer Camino de Santiago, el que recorrió el rey Alfonso II el Casto en el siglo IX. Dentro de la catedral se guarda la Cámara Santa, Patrimonio de la Humanidad, con la Cruz de los Ángeles y la Cruz de la Victoria, el símbolo de Asturias. Y si os gusta el arte, a pocos minutos de aquí tenéis el prerrománico asturiano: Santa María del Naranco, San Miguel de Lillo y Santullano. Son iglesias de hace más de mil cien años, un conjunto único en Europa.

Se graba también como `fixtures/audio/catedral-es-60s.wav` (16 kHz, mono) para las pruebas, y un monólogo denso de 3 minutos como `fixtures/audio/monologo-es-3min.wav`.

## 11. Requisitos no funcionales

| Área | Requisito | Cómo se verifica |
| --- | --- | --- |
| Retraso de la voz original | < 500 ms del guía al oyente en español | Prueba acústica (§12.7) |
| Retraso de la traducción | p50 < 2 s, p95 < 3 s, máx. < 6 s en 3 min de habla continua (§8.5) | `pnpm latency` |
| Subtítulos parciales | Visibles < 1,2 s después de pronunciar la palabra | `pnpm latency` (columna de parciales) |
| Tiempo de unión | Del escaneo del QR al primer audio: p90 < 10 s en 4G | Playwright + prueba manual con 5 móviles |
| Escala por sesión | Diseño para 60 oyentes; límite duro 150; probado con 40 simulados + 10 reales | `pnpm loadtest` |
| Escala del worker | 3 sesiones simultáneas con 3 idiomas en `shared-cpu-2x` con CPU < 70 % (estimación a medir) | `pnpm loadtest` con 3 sesiones |
| Recuperación | Reinicio del worker → la sesión vuelve a traducir en < 15 s | Test de integración que mata el proceso |
| Coste | ≈ 0,03 $ por minuto de sesión con 3 idiomas, independiente del número de oyentes; freno diario | Contador del worker vs facturación de Soniox tras el ensayo |
| Datos y batería del oyente | Audio Opus ~24–32 kbit/s (≈ 15 MB/h); modo bolsillo | Medición en Chrome DevTools |
| Compatibilidad del oyente | Safari iOS 18.4+ (necesario para *wake lock* fiable), Chrome Android reciente, Samsung Internet reciente | Matriz de dispositivos (§12.8) |
| Compatibilidad del guía | Chrome Android o Chrome/Safari de escritorio (recomendado); Safari iOS con pantalla encendida | Matriz de dispositivos |
| Rendimiento web | Lighthouse móvil ≥ 90; JS inicial de `/l/[code]` < 150 KB | Lighthouse en CI (sobre la *preview*) |
| Accesibilidad | WCAG 2.2 AA (§9.7) | Lighthouse 100 + revisión manual |
| Privacidad (RGPD) | Ver abajo | Revisión de código + checklist |
| Seguridad | Ver abajo | Revisión de código + `secretlint` en CI |

**Privacidad (RGPD) — decisiones:**

1. **No se guarda audio por defecto, nunca.** El worker no escribe audio en disco; los subtítulos solo viven en memoria (*ring buffer* de 50 por idioma) y desaparecen al terminar la sesión.
2. Transcripción: solo si el guía activa `saveTranscript` en su tour; se borra a los 30 días.
3. Oyentes anónimos: `anonId` aleatorio en `localStorage`; no se piden datos personales; las reseñas no guardan IP ni identificador. Las IP solo se usan en memoria para el *rate limit*.
4. Aviso de IA al oyente antes de escuchar: "La traducción se genera automáticamente con IA" (transparencia exigida por la ley europea de IA para contenido generado por IA).
5. Página `/privacidad` con encargados del tratamiento (LiveKit, Soniox, Vercel, Neon, Fly.io), finalidad, base legal y contacto. Los humanos firman o aceptan los DPA de cada proveedor.
6. Soniox: solicitar la residencia de datos en la UE (se habilita por petición a soporte); según su documentación, el contenido enviado no se usa para entrenar sus modelos.

**Seguridad — decisiones:**

- Secretos solo en variables de entorno de Vercel y Fly.io (`fly secrets set`). `.env.local` en `.gitignore`. CI ejecuta `secretlint` sobre todo el repo.
- La clave de Soniox nunca llega al navegador.
- Tokens de LiveKit de corta duración y con permisos mínimos por rol (§6.2).
- Worker accesible solo con `Authorization: Bearer` (`WORKER_SHARED_SECRET`, 32+ bytes aleatorios); callbacks a la web con `INTERNAL_CALLBACK_SECRET` distinto; *webhook* de LiveKit verificado con `WebhookReceiver`.
- Clave del proyector: 32 bytes aleatorios en la URL, guardada como SHA-256.
- *Rate limit* en memoria por IP en `/join/:code/token` (10/min) y `/feedback` (3/min); `maxParticipants` en la sala.
- Cabeceras: CSP estricta (orígenes de LiveKit y la propia app), `Permissions-Policy: microphone=(self)`, `Referrer-Policy: strict-origin-when-cross-origin`.
- Contraseñas: Better Auth (hash por defecto). `BETTER_AUTH_SECRET` de 32+ caracteres.

---

## 12. Estrategia de pruebas

### 12.1 Pirámide y propietarios

| Nivel | Herramienta | Dueño | Se ejecuta |
| --- | --- | --- | --- |
| Unitarias | Vitest | cada agente en sus paquetes | cada commit (CI) |
| Contrato | Vitest + fixtures + *snapshot* de JSON Schema | A (esquemas), B y C (sus productores/consumidores) | CI |
| Integración del worker | Vitest + `livekit-server --dev` en Docker + motores *mock* | C | CI |
| End-to-end | Playwright Test | A (arnés), B (UI), C (tiempo real) | CI con *mocks*; `pnpm e2e:staging` con motores reales a demanda |
| Carga | `tools/loadtest` (rtc-node) | C | manual: dom 29, mié 2 |
| Retraso | `tools/latency` | C | manual: dom 29, mié 2, jue 3 |
| Acústica y dispositivos reales | checklist manual | humanos | lun 30, mié 2, jue 3 |

### 12.2 Unitarias (mínimos obligatorios)

- `pipeline/segmenter`: una tabla de casos por regla de §8.4 (puntuación, `<end>`, coma con 39/40 caracteres, 120 caracteres, silencio de 699/700 ms, `flush`), tokens no finales que no deben generar segmento, texto vacío o de ruido.
- `pipeline/lagController` con reloj simulado: (a) ritmo estable → N0 todo el rato; (b) ráfaga de 30 s de habla densa → sube a N2 y vuelve a N0 con histéresis; (c) alemán con audio 25 % más largo → nunca N4; (d) TTS con TTFB de 1,5 s → N3 y alerta al guía; (e) caso extremo → N4 y resincronización con `skipped`.
- `pipeline/condense`: no toca números, fechas ni términos del glosario.
- `pipeline/cost`: valores de §8.9.
- `web/server`: generador de códigos (alfabeto, unicidad entre sesiones activas), cuotas por plan, *grants* de tokens por rol, normalización del glosario (`term_norm`).

### 12.3 Contrato

- `packages/contracts/test/fixtures/{valid,invalid}/*.json`: al menos un ejemplo válido y uno inválido por esquema.
- *Snapshot* de `schema/*.json`: si cambia, el test falla con el mensaje "Cambio de contrato: requiere etiqueta contract-change".
- Rutas de la API: tests que invocan los *route handlers* con objetos `Request` y validan la respuesta con el esquema.
- Worker: con motores *mock*, se capturan todas las llamadas a `publishData` y se validan con `RealtimeMessageSchema`.

### 12.4 End-to-end (Playwright)

Proyectos en `apps/web/playwright.config.ts`:

| Proyecto | Dispositivo | Notas |
| --- | --- | --- |
| `guide` | Desktop Chrome | `launchOptions.args`: `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture=fixtures/audio/catedral-es-60s.wav` |
| `listener-ios` | `devices['iPhone 15']` (WebKit) | WebKit de Playwright no reproduce todas las políticas de audio de iOS: no sustituye a la prueba en iPhone real |
| `listener-android` | `devices['Pixel 7']` (Chromium) | |
| `projector` | 1920×1080 Chromium | |

Escenarios obligatorios:

1. **E1** Guía: registro → "Usar el tour de ejemplo" → preparar emisión → comprobación previa en verde → emitir.
2. **E2** Oyente: `/l/<code>` → elige `en` → "Empezar a escuchar" → recibe un subtítulo final en < 15 s y la pista `tr-en` queda suscrita.
3. **E3** Cambio de idioma `en` → `de` sin recargar.
4. **E4** Reconexión: `context.setOffline(true)` 5 s → banner "Reconectando…" → vuelve y aparecen los subtítulos perdidos (backfill).
5. **E5** Fin del tour → pantalla de cierre en el idioma del oyente → envía 5 estrellas → 201.
6. **E6** Proyector: `waiting` → `live` al unirse un oyente → `summary` al terminar.
7. **E7** Estados de error: código inexistente, sesión `scheduled`, sala llena (forzando `maxParticipants` bajo en test).
8. **E8** Visual: capturas de todas las pantallas en los 4 proyectos y en claro/oscuro, guardadas como artefacto (no se comparan píxel a píxel; las revisa B).

### 12.5 Prueba de carga

`pnpm loadtest -- --session <id> --listeners 40 --langs en:15,fr:10,de:10,es:5 --duration 180`

- Cada *bot* (rtc-node) obtiene token por la API pública, se une, se suscribe a su pista y registra: tiempo de unión, tiempo hasta la primera trama de audio, huecos de audio > 200 ms, subtítulos recibidos y su retraso.
- Se reparten en 4 procesos de 10 *bots*.
- **Criterio:** 0 uniones fallidas; < 1 hueco por minuto por *bot*; el p95 de retraso no empeora más de 200 ms respecto a la prueba con 1 oyente; CPU del worker < 70 %.
- Para no gastar minutos de LiveKit Cloud, las ejecuciones de desarrollo usan `livekit-server --dev` en Docker local; solo la ejecución final del miércoles va contra LiveKit Cloud. Opcional: `lk load-test` de la CLI de LiveKit para estresar solo el SFU (comprobar opciones con `lk load-test --help`).

### 12.6 Prueba de retraso

`pnpm latency -- --session <id> --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30`

`tools/fake-guide` publica el WAV en tiempo real como `guide-mic`; `tools/latency` escucha los `caption` y `status`, y a la vez simula 30 oyentes. Salida (se pega en el PR y en `docs/DECISIONS.md`):

```
| lang | segments | p50 ms | p95 ms | max ms | skipped % | speed avg | partial p50 ms |
```

Criterio: los objetivos de §8.5.

### 12.7 Prueba acústica (humanos)

Un móvil de guía y uno de oyente uno junto al otro, ambos grabados por el micrófono de un portátil (Audacity). Se mide a ojo en la forma de onda la distancia entre la frase original y el inicio de su traducción, en 5 frases. Se repite con la voz original. Resultado esperado: dentro de ±300 ms de lo que dice `pnpm latency`.

### 12.8 Matriz de dispositivos reales (humanos, lun 30 y mié 2)

| Dispositivo | Navegador | Casos |
| --- | --- | --- |
| iPhone con iOS 18.4+ (y uno con iOS 26 si hay) | Safari | E2, E3, E4, pantalla bloqueada (comprobar el comportamiento de §14.2), modo bolsillo, auriculares con cable y Bluetooth |
| Android reciente | Chrome | E2–E5, segundo plano (anotar si el audio sigue) |
| Android Samsung | Samsung Internet | E2 |
| Móvil del guía (Android) | Chrome | E1, 20 min continuos con pantalla encendida, batería consumida |

---

## 13. Variables de entorno y cuentas externas

**Las cuentas las crean los humanos.** Los agentes nunca crean cuentas, nunca introducen datos de pago y nunca escriben valores de secretos en ficheros versionados.

### 13.1 Cuentas

| Servicio | Plan recomendado | Quién | Para qué | Notas |
| --- | --- | --- | --- | --- |
| GitHub | Repo privado `radioguia` | humanos | código, CI | Activar *secret scanning* |
| LiveKit Cloud | Build (gratis, 100 participantes simultáneos); valorar Ship la semana de la demo | humanos | SFU | Crear proyecto `radioguia-demo`; copiar URL, API key y secret; configurar *webhook* a `/api/internal/livekit/webhook`. Revisar minutos incluidos en la página de precios antes de las pruebas de carga |
| Soniox | Pago por uso con saldo (p. ej. 20 $) | humanos | STT, traducción, TTS | Escribir a soporte para pedir la región UE; revisar el límite de flujos concurrentes (necesitamos ≥ 8 para una sesión con margen) |
| Vercel | Hobby | humanos | web | Vincular el repo; región de funciones `fra1` |
| Fly.io | Pago por uso | humanos | worker | `fly launch` lo ejecuta un humano o C con el `fly.toml` ya escrito y la sesión de `flyctl` del humano |
| Neon | Free | humanos | Postgres | Región `aws-eu-central-1`; una rama `dev` y una `main` |
| Cartesia | Pro (opcional) | humanos | *fallback* de TTS | Solo si el ensayo del domingo lo pide |
| Google AI Studio | Clave de pago (opcional, P2) | humanos | Gemini Live Translate | El plan gratuito limita las conexiones simultáneas |
| Sentry | Developer (opcional) | humanos | errores | Si no, logs |
| Dominio | Opcional | humanos | URL corta para el QR | Sirve `radioguia.vercel.app` si no |

### 13.2 Variables (`.env.example`)

| Variable | Dónde | Ejemplo / formato | Descripción |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | web | `https://radioguia.vercel.app` | URL base para enlaces y QR |
| `DATABASE_URL` | web, db | `postgres://…neon.tech/…?sslmode=require` | Neon |
| `BETTER_AUTH_SECRET` | web | 32+ caracteres aleatorios | Firma de sesiones |
| `BETTER_AUTH_URL` | web | igual que `NEXT_PUBLIC_APP_URL` | |
| `REQUIRE_EMAIL_VERIFICATION` | web | `false` | |
| `LIVEKIT_URL` | web, translator, tools | `wss://radioguia-demo-xxxx.livekit.cloud` | |
| `NEXT_PUBLIC_LIVEKIT_URL` | web (cliente) | igual | |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | web, tools | — | Tokens y RoomService |
| `WORKER_URL` | web | `https://radioguia-translator.fly.dev` | |
| `WORKER_SHARED_SECRET` | web, translator | 32 bytes hex | web → worker |
| `INTERNAL_CALLBACK_SECRET` | web, translator | 32 bytes hex | worker → web |
| `SONIOX_API_KEY` | translator | — | Solo en Fly.io |
| `SONIOX_WS_URL` | translator | `wss://stt-rt.soniox.com/transcribe-websocket` (o `wss://stt-rt.eu.soniox.com/transcribe-websocket`) | |
| `SONIOX_TTS_WS_URL` | translator | `wss://tts-rt.soniox.com/tts-websocket` (o el `.eu.`) | |
| `SONIOX_STT_MODEL` / `SONIOX_TTS_MODEL` | translator | `stt-rt-v6` / `tts-rt-v2` | |
| `DEFAULT_TTS_VOICE` | translator | nombre de voz elegido en el ensayo | |
| `TTS_PROVIDER` | translator | `soniox` \| `cartesia` \| `mock` | |
| `STT_ENGINE` | translator | `soniox-cascade` \| `gemini-live` \| `mock` | |
| `CARTESIA_API_KEY`, `GEMINI_API_KEY` | translator | opcionales | |
| `UPLINK_MS` | translator | `120` | §8.2 |
| `AI_DAILY_BUDGET_USD` | translator | `20` | §8.9 |
| `CONDENSE_LLM` | translator | `off` | P2 |
| `LOG_LEVEL` | translator | `info` | |
| `PORT` | translator | `8787` | |
| `NEXT_PUBLIC_MOCK_REALTIME` | web | `0` \| `1` | Modo sin LiveKit para B |
| `SEED_DEMO_PASSWORD` | db (local) | — | Solo para `pnpm db:seed` |
| `SENTRY_DSN` | web, translator | opcional | |

---

## 14. Riesgos y decisiones abiertas

### 14.1 Riesgos técnicos obligatorios, con su decisión

| # | Riesgo | Decisión tomada |
| --- | --- | --- |
| 1 | **Acumulación de retraso** en monólogos largos (la traducción espera contexto y la voz traducida dura más) | Traducción en streaming de Soniox (trozos antes del final de la frase) + segmentador con 6 reglas de corte (§8.4) + controlador por niveles con velocidad 1,0–1,3, recorte de silencios, condensación ligera por reglas, resincronización por encima de 7 s y aviso al guía (§8.5). Objetivo: **p95 < 3 s en 3 min de habla continua**, máx. < 6 s, < 3 % de segmentos descartados. Medido con `pnpm latency`; plan de ajuste en 5 pasos si no se cumple. |
| 2 | **iPhone con la pantalla bloqueada** | **Verificado:** Safari en iOS suspende WebRTC y Web Audio en cuanto se bloquea la pantalla o Safari pasa a segundo plano (hay una petición abierta en los foros de Apple para permitirlo); no hay forma web fiable de mantener la llamada. **Decisión para el concurso: modo "pantalla encendida"**: *wake lock* de pantalla (fiable desde iOS 18.4, también en apps añadidas a la pantalla de inicio), modo bolsillo OLED negro para ahorrar batería, re-solicitud del *wake lock* al volver (`visibilitychange`) y capa "Toca para seguir escuchando" que reconecta y reanuda el audio. Se avisa en la página de entrada en iOS: "Mantén la pantalla encendida mientras escuchas". **Después del concurso:** app nativa iOS con Expo + SDK de LiveKit para React Native y el modo de audio en segundo plano (`UIBackgroundModes: audio`, sesión de audio de reproducción), que es el mecanismo que Apple documenta para seguir reproduciendo con la pantalla bloqueada. **Descartado:** emitir además un flujo HTTP de audio para iOS (añade segundos de retraso y hay informes de comportamiento inconsistente también con streams de radio en iOS 26). **El guía:** Safari también corta el micrófono en segundo plano, así que el guía usa Android/escritorio o mantiene la pantalla encendida (*wake lock* en la consola). |
| 3 | **Mala cobertura y ruido en la calle** | Audio Opus de voz (~24–32 kbit/s), DTX y RED en el micro del guía; reconexión automática de LiveKit + reintentos con espera exponencial + *backfill* de subtítulos por RPC; **la voz original siempre disponible**: si la traducción de un idioma se degrada, el oyente pasa solo a la voz original con un aviso. Ruido: micrófono de solapa o auriculares con micro para el guía, `noiseSuppression` del navegador, Soniox es robusto a ruido; opcional el filtro de ruido de LiveKit Cloud si el plan lo permite (comprobar). En interiores sin cobertura (iglesias, museos): router 4G/5G del guía como plan (documentado en la ayuda). |
| 4 | **Nombres propios** (Santullano, Naranco…) | Glosario por tour con `terms` (transcripción) y `translation_terms` por idioma (traducción) en el contexto de Soniox (§8.3); el *seed* trae 23 términos de Oviedo. El guía ve en directo cómo se transcribe para corregir el glosario después. Riesgo residual: la pronunciación de nombres españoles por la voz inglesa/alemana; se prueba de oído el sábado y, si suena mal, se prueba otra voz o Cartesia. |
| 5 | **Escala: 30+ oyentes en una sala** | Una sala por sesión, suscripción selectiva (cada oyente recibe una sola pista), un único participante traductor, `maxParticipants: 150`. LiveKit Cloud plan Build admite 100 participantes simultáneos en el proyecto. Prueba de carga con 40 *bots* + 10 móviles. Wifi de la sala: plan B0 (datos móviles o router propio). |
| 6 | **Coste** | ≈ 2,8 $ por un tour de 90 min con 3 idiomas (≈ 0,03 $/min), independiente de los oyentes (§8.9). Límites: 240 min por sesión, TTS perezoso, cierre por inactividad, cuota mensual por plan con modo solo subtítulos y freno diario global `AI_DAILY_BUDGET_USD`. |

### 14.2 Otros riesgos

| Riesgo | Decisión |
| --- | --- |
| Dependencia de un solo proveedor de IA (Soniox) | Interfaces `SttTranslateEngine` y `TtsEngine`; Cartesia como TTS alternativo listo por variable; Gemini Live como motor alternativo P2. Para la demo, plan B2 (grabación del ensayo). |
| Política de reproducción automática de audio | `room.startAudio()` siempre dentro del gesto de "Empezar a escuchar"; capa `audio_blocked` si `canPlaybackAudio` es falso; llamar a `play()` explícitamente en Safari tras adjuntar la pista. |
| Auriculares Bluetooth añaden retraso | Aceptado (suelen sumar 150–250 ms). La ayuda recomienda auriculares con cable para quien quiera mínimo retraso. |
| Límites de planes gratuitos (minutos de LiveKit, cómputo de Neon) | Pruebas de carga en `livekit-server` local; Neon con escala a cero; los humanos valoran subir LiveKit a Ship del 1 al 5 de diciembre. |
| Integración entre tres agentes | Contratos congelados (§6), *mocks* en ambos lados (`MOCK_REALTIME` en la web, motores *mock* y `fake-guide` en el worker), hitos de integración con fecha (Anexo A) y CI obligatoria. |
| Calidad de la traducción | Glosario, subtítulos para comprobar, botón "No he entendido", voz original de fondo opcional. Se revisan los subtítulos del ensayo y se ajusta el glosario. |
| Ley europea de IA y RGPD | Aviso de IA al oyente, sin audio guardado, transcripción opt-in con borrado, página de privacidad, DPA con proveedores (§11). |
| Falta de tiempo (6 días) | Orden de recorte si vamos tarde: (1) P2 fuera; (2) importar CSV y vista previa de voces fuera; (3) landing reducida a hero + cómo funciona + precios; (4) resumen de sesión simplificado. **Nunca se recorta:** voz traducida + subtítulos + proyector + plan B. |

### 14.3 Decisiones abiertas para los humanos (con la opción por defecto ya elegida)

| Decisión | Por defecto si nadie dice nada | Fecha límite |
| --- | --- | --- |
| Fecha exacta del vídeo (lunes 30 o martes 1) | Entregar el lunes 30 por la noche | sáb 28 |
| Subir LiveKit a Ship la semana de la demo | Sí, si los minutos del plan Build bajan del 30 % el miércoles | mié 2 |
| Región UE de Soniox | Pedirla hoy; si no llega, endpoint global | jue 3 |
| Voz de TTS por idioma | La que elija C en la escucha del sábado | dom 29 |
| Móvil y micrófono del guía en la demo | Android + micrófono inalámbrico de solapa | lun 30 |
| Dominio propio | No; `radioguia.vercel.app` | — |
| Motor Gemini (P2) | No se implementa salvo que M2 se cierre antes de la hora | dom 29 |

---

## 15. Fuentes

Verificadas el 28/11/2026.

**LiveKit**
- LiveKit Agents para Node.js (versión y migración 1.5): https://docs.livekit.io/reference/agents-js
- Receta "Pipeline translator" (Deepgram + LLM + ElevenLabs): https://docs.livekit.io/reference/recipes/pipeline_translator
- Receta "TTS translator" con Gladia: https://docs.livekit.io/reference/recipes/tts_translator
- Módulo beta de traducción de LiveKit Agents (Python): https://docs.livekit.io/reference/python/livekit/agents/beta/translation/index.html
- Ejemplo de Google con Gemini Live + LiveKit (una sesión por idioma compartida): https://github.com/google-gemini/gemini-live-translate-livekit
- SDK `@livekit/rtc-node`: https://docs.livekit.io/reference/client-sdk-node/index.html y clase `AudioSource`: https://docs.livekit.io/reference/client-sdk-node/classes/AudioSource.html
- Cuotas y límites de LiveKit Cloud (100 participantes en Build): https://docs.livekit.io/home/cloud/quotas-and-limits/
- Precios de LiveKit Cloud: https://livekit.com/pricing y entrada del blog sobre planes: https://livekit.com/blog/towards-a-future-aligned-pricing-model
- Agents UI (registro shadcn, visualizadores): https://docs.livekit.io/frontends/agents-ui/ y https://docs.livekit.io/frontends/agents-ui/audio-visualizer/prebuilt/
- Plugin Soniox para LiveKit Agents: https://docs.livekit.io/agents/models/stt/plugins/soniox/

**Transcripción, traducción y voz**
- Soniox, precios (STT ≈ 0,12 $/h con traducción incluida; TTS ≈ 0,70 $/h): https://soniox.com/pricing
- Soniox, traducción en tiempo real (formato de tokens, `stt-rt-v6`): https://docs.soniox.com/translation/stt-translation/rt-translation
- Soniox, API WebSocket (configuración, límites, errores): https://docs.soniox.com/api-reference/stt/websocket-api
- Soniox, traducción voz a voz con TTS: https://soniox.com/docs/translation/sts-translation
- Soniox, velocidad del TTS (0,7–1,3): https://soniox.com/docs/tts/concepts/speech-speed
- Soniox TTS (`tts-rt-v2`, 60+ idiomas): https://soniox.com/text-to-speech
- Soniox, SDK de Node: https://soniox.com/docs/stt/SDKs/node-SDK
- Soniox, residencia de datos y UE: https://soniox.com/docs/stt/data-residency y https://soniox.com/europe
- Soniox, comparativa de precios de traducción de voz (fuente del proveedor): https://soniox.com/compare/translate/pricing
- Deepgram, precios (Nova-3): https://deepgram.com/pricing
- OpenAI, guía de `gpt-realtime-translate`: https://developers.openai.com/cookbook/examples/voice_solutions/realtime_translation_guide
- Gemini 3.5 Live Translate: https://ai.google.dev/gemini-api/docs/live-api/live-translate y anuncio: https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-3-5-translate/
- Cartesia Sonic 3 en LiveKit (idiomas, `speed` 0,6–1,5): https://docs.livekit.io/agents/integrations/tts/cartesia/
- ElevenLabs, optimización de latencia: https://elevenlabs.io/docs/eleven-api/guides/how-to/best-practices/latency-optimization

**Safari iOS**
- Petición en los foros de Apple para permitir WebRTC en segundo plano: https://developer.apple.com/forums/thread/774239
- Apple QA1626, audio con la pantalla bloqueada en apps nativas: https://developer.apple.com/library/ios/qa/qa1626/_index.html
- Notas de Safari 18.4 (arreglo del *wake lock* en apps de pantalla de inicio): https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes
- Soporte de Screen Wake Lock: https://caniuse.com/wake-lock
- Bug de WebKit sobre el micrófono en segundo plano: https://bugs.webkit.org/show_bug.cgi?id=226620
- Informe de streams de radio que se paran al bloquear en iOS 26: https://discussions-cn-prz.apple.com/thread/256172117

**Herramientas de interfaz para agentes**
- Playwright MCP: https://github.com/microsoft/playwright-mcp
- Plugin `frontend-design` de Anthropic: https://claude.com/plugins/frontend-design y repositorio `anthropics/claude-plugins-official`
- shadcn/ui, CLI v4: https://ui.shadcn.com/docs/changelog/2026-03-cli-v4 y MCP (CLI 3): https://ui.shadcn.com/docs/changelog/2025-08-cli-3-mcp
- Magic UI (*skill*): https://skills.sh/magicuidesign

**Plataforma**
- Next.js 16 y su política de soporte: https://nextjs.org/support-policy y blog: https://nextjs.org/blog
- Better Auth, adaptador Drizzle: https://better-auth.com/docs/adapters/drizzle
- Neon, límites del plan gratuito: https://neon.com/faqs/free-plan-limits-and-quotas
- Fly.io, consolidación de regiones (Madrid en desuso): https://fly.io/blog/the-region-consolidation-project/

**Datos de negocio** (del plan de empresa): INE Frontur, Ministerio de Industria y Turismo, Principado de Asturias, MiGijón, GuruWalk (ver el documento "Radioguía — plan de empresa").

---

## Anexo A. Plan de trabajo por agente e hitos

Horas en Europe/Madrid. Cada hito tiene una **demo de integración** que verifica un humano.

| Hito | Fecha | Definición de "hecho" |
| --- | --- | --- |
| **M0 Andamiaje** | sáb 28, 23:00 | Monorepo con los paquetes de §5; `packages/contracts` copiado de §6 con tests; CI en verde; `.env.example`; web desplegada en Vercel (*preview*) con la landing provisional; worker desplegado en Fly.io respondiendo `/healthz`; BD migrada y con *seed*. Humanos: cuentas creadas, secretos cargados, WAV de *fixtures* grabados. |
| **M1 Primer sonido** | dom 29, 13:00 | Un guía real habla en la web; un móvil real oye la traducción al inglés y ve subtítulos. Feo pero funciona de punta a punta con Soniox. |
| **M2 Producto completo en bruto** | dom 29, 23:59 | 3 idiomas, glosario, controlador de retraso, eventos `status`, consola del guía, reproductor del oyente con todos los estados de §2.3 en modo funcional, proyector básico. Informe de `pnpm latency` con p95 por idioma. |
| **M3 Listo para grabar** | lun 30, 10:00 | Landing, oyente, consola del guía y proyector con el diseño de §9 terminado. Grabación del vídeo en el casco antiguo (mañana, con luz) y montaje; entrega lunes 30 por la noche. |
| **M4 Endurecido** | mié 2, 20:00 | Prueba de carga superada; reconexión con *backfill*; plan B2 (*replay*) funcionando; pruebas en iPhone y Android reales; Lighthouse; textos traducidos y revisados. |
| **M5 Congelación** | jue 3, 18:00 | Etiqueta `demo-2026-12-04`; 3 ensayos completos seguidos sin fallos; `docs/RUNBOOK-DEMO.md` terminado. Después de M5 solo se corrigen fallos críticos. |

### Agente A — Plataforma

| Hito | Tareas |
| --- | --- |
| M0 | Andamiaje (§5); `packages/contracts` (§6) con fixtures y *snapshot*; `packages/config`; `packages/db` con esquema (§7), migraciones y *seed*; Better Auth; `proxy.ts`; `.env.example`; CI (`typecheck`, `lint`, `test`, `build`, `secretlint`); `vercel.json`/configuración de región; arnés de Playwright con proyectos de §12.4 y *fixtures* de usuario. |
| M1 | `POST /tours/:id/sessions`, `/sessions/:id/start`, `/join/:code`, `/join/:code/token`, tokens de LiveKit por rol, `worker-client.ts` (start/stop/prewarm), creación de sala; `apps/web/src/lib/api-client.ts` tipado con los contratos para que B lo use. |
| M2 | Resto de la API de §6.2; cuotas; *rate limit*; recepción de métricas y resumen; *webhook* de LiveKit (reintento de `start` si el traductor sale); QR en SVG; clave de proyector; `/voices/preview` (llama al worker o a Soniox TTS desde el servidor con caché). |
| M3–M4 | E2E E1, E5, E7; cabeceras de seguridad; página de privacidad (contenido legal, B la maqueta); revisión RGPD; ayudar a C con despliegue de Fly.io (máquina de *standby*). |

### Agente B — Experiencia

| Hito | Tareas |
| --- | --- |
| M0 | Instalar `frontend-design`, Playwright MCP y shadcn MCP; `tokens.css` (§9.2), fuentes (§9.3), `Logo`, primitivas de shadcn, modo claro/oscuro; `MockRealtimeDriver` que reproduce `fixtures/captions/demo-catedral.json` (hasta que C lo genere, uno escrito a mano con el texto de §10.5 traducido) emitiendo `CaptionEvent` y `StatusEvent` válidos. |
| M1 | Página de entrada y reproductor del oyente conectados a LiveKit real (`useListenerSession`); consola mínima del guía con `MicButton` publicando `guide-mic` (`useGuideBroadcast`). |
| M2 | Todos los estados del oyente (§2.3); consola completa (§2.2 G5); asistente de tour y glosario; comprobación previa; proyector (`useProjectorFeed`) con `waiting`/`live`/`summary`; `packages/i18n` con los 6 idiomas. |
| M3 | Pulido visual completo (§9), animaciones (§9.6), landing, revisión con la lista §9.8 en todas las pantallas. |
| M4 | Accesibilidad (§9.7), Lighthouse, modo bolsillo, *wake lock* y capa de reanudación en iOS, E2E E2, E3, E4, E6, E8 (con C). |

### Agente C — Tiempo real e IA

| Hito | Tareas |
| --- | --- |
| M0 | Esqueleto del worker (Fastify, auth, `/healthz`, `/metrics`), `Dockerfile` y `fly.toml` (región `cdg`); `packages/pipeline` con tipos (§6.7) y tests vacíos; `tools/fake-guide`; motores *mock* deterministas. Escucha de voces de Soniox TTS en en/fr/de y elección de `DEFAULT_TTS_VOICE`. |
| M1 | `TourSession` con 1 flujo `es` + 1 flujo `en`, segmentador básico (reglas 1, 2, 5), TTS de Soniox, publicación de `tr-en` y `caption`. |
| M2 | N idiomas, glosario en el contexto, segmentador completo, controlador de retraso (§8.5), `status` 1 Hz, control `pause/resume/flush`, `flag`, TTS perezoso, `prewarm`, métricas y resumen hacia la web; `tools/latency` y primer informe; grabar `fixtures/captions/demo-catedral.json` de una sesión real para B. |
| M3 | Ajuste del retraso hasta cumplir §8.5; RPC `backfill` y `ping`; rotación de flujos; errores de §8.7. |
| M4 | `tools/loadtest` y prueba de carga; `tools/demo-replay` para el plan B2; test de reinicio del worker; Cartesia como *fallback*; `docs/RUNBOOK-DEMO.md`. P2 (Gemini) solo si todo lo anterior está cerrado. |

**Dependencias críticas:** A entrega `contracts` en la primera hora (B y C empiezan a la vez usando este documento); A entrega tokens y `start` antes de las 10:00 del domingo para M1; C entrega la grabación de subtítulos reales antes del lunes 08:00 para que B pula con datos reales.

---

## Anexo B. Plantilla de `CLAUDE.md` (raíz del repo)

```markdown
# Radioguía — instrucciones para agentes

Lee docs/BRIEFING.md entero antes de tocar nada. Es la fuente de verdad.

- Eres el Agente {A|B|C}. Solo editas tus carpetas (BRIEFING §0 y §5).
- Contratos: importa de @radioguia/contracts. No los cambies sin la etiqueta contract-change.
- Nunca crees cuentas, ni introduzcas pagos, ni escribas secretos en ficheros versionados.
- Si te falta una clave: usa los mocks (NEXT_PUBLIC_MOCK_REALTIME=1, STT_ENGINE=mock, TTS_PROVIDER=mock).
- Antes de un PR: pnpm typecheck && pnpm lint && pnpm test (y pnpm e2e si tocas UI o tiempo real).
- UI (Agente B): capturas con Playwright MCP en iPhone 15, Pixel 7 y 1920x1080, claro y oscuro; lista §9.8.
- Decisiones no previstas: elige la opción más simple que funcione en la demo del viernes y apúntala en docs/DECISIONS.md.
- Consulta la documentación oficial actual de cada librería antes de usar su API; no confíes en tu memoria.
```

