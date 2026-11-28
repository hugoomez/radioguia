# Plan C · PRODUCT-UI — producto e interfaz

> **Agente:** C. **Rama:** `feat/C-NN-nombre`. **Worktree:** `../radioguia-C`.
> **Arranca:** con la etiqueta `common-done`. **Termina su trabajo en paralelo:** martes 1/12, 23:59 (con un hito duro el **lunes 30 a las 13:00: listo para grabar el vídeo**); después, `INTEGRATION.md`.
> **Lee antes:** `CLAUDE.md`, `docs/BRIEFING.md` (sobre todo §1.3, **§2 entero**, **§9 entero**, §10), `docs/design/DESIGN-SYSTEM.md` y `docs/plans/00-COMMON.md` §0 y K03 (la API de los *hooks* que vas a consumir).

---

## 1. Objetivo y propiedad

**Objetivo:** que Radioguía parezca y se sienta como el producto de una startup de primer nivel: app del turista, app del guía, panel del proyector (lo más espectacular del producto, porque es lo que ve el jurado) y landing. El diseño es la prioridad: cada pantalla con estados vacíos, de carga y de error diseñados, modo oscuro, móvil primero, animaciones cuidadas y revisión visual crítica antes de darla por terminada.

**Carpetas de las que C es dueño:**

- `apps/web/src/app/(marketing)/`, `(auth)/`, `(guide)/`, `(listener)/`, `(projector)/`, `(internal)/`
- `apps/web/src/app/layout.tsx`, `globals.css`, `not-found.tsx`, `error.tsx`, `manifest.ts`, `icon.tsx`
- `apps/web/src/components/` (incluye `ui/` de shadcn, `agents-ui/`, `magicui/`, `brand/`, `motion/`)
- `apps/web/src/features/` (composición de pantallas, formularios, estado de UI; **no** lógica de LiveKit)
- `apps/web/src/styles/`, `apps/web/src/fonts/`, `apps/web/public/`, `apps/web/components.json`
- `apps/web/e2e/specs/ui/`
- `packages/i18n/`, `docs/design/`, `docs/plans/status/C.json`

**Compartidas (con cuidado):** `apps/web/package.json` y `pnpm-lock.yaml` (para añadir dependencias de UI), `docs/plans/BLOCKERS.md` (sección C), `docs/DECISIONS.md`.

**NO puede tocar:** `apps/web/src/app/api/`, `src/server/`, `src/lib/`, `proxy.ts`, `next.config.ts`, `playwright.config.ts`, `e2e/harness/` (de A); `packages/realtime-client/` (de A; **la API de `src/api.ts` es contrato**); nada de `apps/translator`, `packages/pipeline`, `tools/`, `fixtures/` (de B). Si una pantalla necesita un dato que el *hook* no da, **no** lo calcules por tu cuenta contra LiveKit: abre un PR `contract/*` para ampliar `api.ts` (plan A §4.3) o un issue `needs-A`.

---

## 2. Dependencias y mocks

| Necesita | De | Mientras no esté, usa |
| --- | --- | --- |
| Tokens, fuentes, shadcn, Agents UI, Magic UI, `/design`, `DESIGN-SYSTEM.md` | Fase común | — |
| Datos de la API | A (`client.http`) | `NEXT_PUBLIC_MOCK_API=1` (`MockApiClient`) |
| Tiempo real | A (`realtime.listener`, `.guide`, `.projector`, `.reconnect`) | `NEXT_PUBLIC_MOCK_REALTIME=1` y `?mock=<escenario>` (`demo` o cualquier estado de `ListenerStatus`/`GuideStatus`/`ProjectorStatus`) |
| Subtítulos reales | B (`fixtures.captions.real`) | Línea de tiempo manual de la fase común |
| Selectores para e2e | A publica `apps/web/e2e/harness/testids.ts` | Usar los nombres de §3.2 de este plan (A los copia de aquí) |

**Regla de oro:** todas las pantallas se construyen y revisan en modo mock con `pnpm dev:mock`. Pasar a datos reales no debe requerir cambiar código de C (solo variables de entorno), porque los *hooks* tienen la misma API en los dos drivers.

---

## 3. Cómo trabaja C

### 3.0 Protocolo de revisión visual (obligatorio en cada pantalla)

Ninguna tarea de pantalla se da por terminada sin este ciclo, documentado en el PR.

1. **Antes de escribir código:** invoca la *skill* `frontend-design` con el apartado del briefing de esa pantalla (§2 y §9.5) y el `DESIGN-SYSTEM.md`. Escribe en el PR, en 5–8 líneas, la intención de diseño: jerarquía, qué es lo primero que se ve, la acción principal, el momento de "detalle" que la hace memorable.
2. **Implementa** con los componentes de `src/components/brand` y las primitivas shadcn; nada de estilos sueltos que no salgan de los tokens.
3. **Abre la pantalla en el navegador con Playwright MCP** (`pnpm dev:mock` en `:3000`):
   - Móvil: servidor `playwright-mobile` (iPhone 15, 390×844) y `browser_resize` a 412×915 (Pixel 7).
   - Escritorio: `playwright` con `browser_resize` a 1440×900; el proyector, además, a **1920×1080**.
   - En cada tamaño: tema oscuro y claro (`?theme=dark|light`, que C implementa en `layout.tsx` para la revisión) y **cada estado relevante** (`?mock=<estado>`).
   - `browser_take_screenshot` (página completa) de cada combinación y `browser_snapshot` para revisar el árbol de accesibilidad (nombres de botones, orden, roles).
   - Para las animaciones: capturas en serie a 0, 150, 300 y 600 ms tras la acción, o una grabación corta si la herramienta lo permite, y lectura del código contra la tabla de §9.6 del briefing.
4. **Critica como un diseñador exigente** (de un equipo tipo Linear, Apple o Stripe). Puntúa de 1 a 5 cada criterio y escribe problemas **concretos** (qué elemento, dónde, por qué está mal, cómo se arregla). Nada de "se ve bien":

   | # | Criterio | Preguntas |
   | --- | --- | --- |
   | 1 | Jerarquía | ¿Lo primero que se ve es lo más importante? ¿Hay una sola acción principal? |
   | 2 | Tipografía | ¿Escala correcta? ¿Interlineado? ¿Longitud de línea? ¿Cifras tabulares en métricas? |
   | 3 | Espaciado y ritmo | ¿Múltiplos de 4? ¿Aire suficiente? ¿Agrupación por proximidad? |
   | 4 | Color y contraste | ¿Solo colores con significado? ¿Contraste AA? ¿Coral solo para directo/acción? |
   | 5 | Alineación y retícula | ¿Bordes alineados? ¿Nada "casi" alineado? |
   | 6 | Coherencia | ¿Mismos componentes y radios que el resto? ¿Iconos del mismo trazo? |
   | 7 | Estados | ¿Vacío, cargando, error, sin conexión diseñados y en el mismo lenguaje visual? |
   | 8 | Textos | ¿Breves, claros, en el idioma y registro correctos? ¿Sin jerga técnica? |
   | 9 | Movimiento | ¿Tiene sentido? ¿Respeta duraciones y `prefers-reduced-motion`? ¿Más de dos animaciones a la vez? |
   | 10 | Acabado | ¿Lo publicaría esa startup en su web tal cual? ¿Hay algún detalle que delate "plantilla"? |

5. **Corrige y repite.** Se aprueba cuando todos los criterios están en ≥ 4 y no queda ningún problema marcado como bloqueante. Máximo **3 rondas** por pantalla; lo que quede pendiente va a `docs/design/DEBT.md` con prioridad, y se sigue.
6. **En el PR:** la intención (paso 1), la tabla de puntuaciones de la última ronda, los problemas corregidos (antes → después, en texto) y el enlace al artefacto de capturas de CI (job `e2e`, spec `specs/ui/visual.spec.ts`). Las capturas no se suben al repo.

### 3.1 Reglas de implementación

- Móvil primero: diseñar a 390 px y ampliar. Objetivos táctiles ≥ 48 px. Usable con una mano en la consola del guía y en el reproductor.
- Modo oscuro y claro en todas las pantallas; oscuro por defecto en guía y proyector; sistema en oyente; "modo sol" en el reproductor.
- Animaciones solo con Motion (`motion/react`) y solo `transform`/`opacity`; presets en `src/components/motion/presets.ts` (de la tabla §9.6 del briefing); `useReducedMotion()` en todos.
- Textos visibles del oyente desde `packages/i18n` (nunca en duro); los del guía, en español en `src/features/guide/copy.ts`.
- Cada pantalla tiene sus estados: vacío, cargando (esqueletos con la forma real del contenido), error recuperable (con acción), error fatal (con salida), sin conexión.
- Rendimiento: `/l/[code]` con < 150 KB de JS inicial; los *hooks* de tiempo real y `livekit-client` se cargan con `import()` dinámico al pulsar "Empezar a escuchar" (el `RealtimeProvider` se monta en ese momento).
- Accesibilidad de §9.7 del briefing desde el principio, no al final.

### 3.2 Selectores para pruebas (`data-testid`)

C los pone; A los copia a `apps/web/e2e/harness/testids.ts` (y C los importa de ahí cuando exista, para no duplicar):

`join-title`, `lang-option-{lang}`, `start-listening`, `player-status`, `caption-current`, `caption-history`, `lang-switch`, `original-toggle`, `flag-button`, `pocket-mode`, `resume-overlay`, `end-screen`, `rating-{n}`, `feedback-submit`, `guide-mic`, `guide-lang-row-{lang}`, `guide-lag-{lang}`, `guide-end`, `preflight-check-{id}`, `go-live`, `projector-qr`, `projector-lane-{lang}`, `projector-cost`, `projector-summary`, `tour-card`, `tour-new`, `glossary-row`, `glossary-add`.

---

## 4. Tareas

Leyenda: **[DEMO]** imprescindible · **[EXTRA]** si sobra tiempo. Hora objetivo. **[VÍDEO]** = tiene que estar pulida para la grabación del lunes 30 a las 13:00.

### C01 · Fundamentos visuales y banco de capturas [DEMO] · dom 29, 02:00

- **Archivos:** `src/styles/tokens.css` (revisar y completar), `src/app/layout.tsx` (parámetro `?theme=` para revisión, `lang` dinámico, fuentes), `src/components/motion/presets.ts`, `src/app/(internal)/design/page.tsx` (ampliar: secciones por componente con todos sus estados), `e2e/specs/ui/visual.spec.ts`, `e2e/specs/ui/routes.ts` (matriz de rutas × estados), `docs/design/DEBT.md`.
- **Pasos:** comprobar contraste de cada par texto/fondo de §9.2 (script `src/styles/contrast.test.ts` con la fórmula WCAG; los que no lleguen a 4,5:1 se ajustan **en los tokens** y se documenta en `DESIGN-SYSTEM.md`); `visual.spec.ts` recorre la matriz (rutas × 4 tamaños × 2 temas × estados `?mock=`) y guarda capturas como artefacto; script `pnpm shots` que lo ejecuta en local.
- **Pruebas:** `contrast.test.ts`; `visual.spec.ts` sin errores de consola.
- **Aceptación:** `/design` aprobado con el protocolo §3.0; **sync** `ui.foundation`.

### C02 · Componentes de marca [DEMO] · dom 29, 07:00

- **Archivos:** `src/components/brand/{Logo,LiveDot,MicButton,SignalRings,LangChip,LagMeter,SpeakingWave,CaptionLine,CaptionStack,CaptionLane,QrPanel,StatusBanner,CostTicker,PocketMode,EmptyState}.tsx` + `index.ts`, tests `*.test.tsx`, entradas en `/design`.
- **Especificación:** la tabla de §9.4 del briefing, con estas precisiones:
  - `Logo`: SVG propio; los tres arcos de la tilde se dibujan con `pathLength` en 600 ms al montar (sin animación con *reduced motion*).
  - `MicButton`: 120 px; anillo VU con `strokeDashoffset` actualizado a 30 Hz desde `micLevel`; estados `on`/`muted`/`disabled`/`error`; `aria-pressed`.
  - `SignalRings`: SVG; un anillo por idioma con su color, radio = `base + k·log2(1+oyentes)`, *spring* al cambiar; con 0 oyentes, anillo discontinuo.
  - `LagMeter`: 10 tramos; umbrales de `LAG` de los contratos; cifra en JetBrains Mono "1,8 s" (coma decimal en español); `role="meter"` con `aria-valuenow`.
  - `CaptionLine`: divide el texto en palabras; anima solo las nuevas (comparando con el render previo por `seq`); parcial en `--text-muted`, final en `--text`; `skipped` en cursiva con icono `FastForward`.
  - `CaptionStack`: actual + 3 anteriores con opacidades 1/0,6/0,4/0,25 y `layout` de Motion.
  - `QrPanel`: SVG de `qrSvgUrl` (o `qrcode` en el cliente con el `joinUrl`), código en mono gigante con separación de letras, variantes `hero`/`sheet`/`corner`; contraste del QR siempre negro sobre blanco (también en oscuro, con marco blanco).
  - `CostTicker`: `number-ticker` de Magic UI con formato `≈ 3,1 ¢`.
  - `EmptyState`: ilustración vectorial propia (arcos + silueta de la catedral en línea fina, color `--stone`).
- **Pruebas:** Testing Library: estados por props, `aria-*` correctos, `CaptionLine` no reanima palabras ya pintadas.
- **Aceptación:** todos los componentes en `/design` con sus estados, aprobados con §3.0; **sync** `ui.components`.

### C03 · Textos multilingües [DEMO] · dom 29, 05:00

- **Archivos:** `packages/i18n/src/{es,en,fr,de,it,pt}.ts`, `src/index.ts` (`t(lang, key, vars?)` tipado: las claves de `es.ts` son la fuente y los demás deben tener exactamente las mismas), `test/i18n.test.ts`.
- **Contenido:** todo el texto del oyente: entrada, reproductor, los 18 estados de §2.3 del briefing (`waiting_guide` incluido), cierre, aviso de IA y privacidad, "Mantén la pantalla encendida" para iOS, ayudas. Registro: informal en inglés, *vous* en francés, *Sie* en alemán, informal en italiano y portugués (§9.9 del briefing).
- **Pruebas:** mismas claves en los 6 idiomas; ninguna cadena vacía; variables interpoladas presentes en todas las traducciones.
- **Aceptación:** **sync** `ui.i18n`. En el PR, pedir revisión humana de en/fr/de (no bloquea el merge).

### C04 · Oyente: página de entrada `/l/[code]` [DEMO] [VÍDEO] · dom 29, 10:00

- **Archivos:** `src/app/(listener)/l/[code]/page.tsx` (servidor: `generateMetadata` con el título del tour), `src/features/listener/JoinScreen.tsx`, `LanguagePicker.tsx`, `JoinStates.tsx`.
- **Pantalla:** la maqueta de §9.5 del briefing. Título del tour en Instrument Serif, guía y ciudad, `LiveDot`, selector de idioma con endónimos (botones de 64 px, punto de color del idioma, el preseleccionado con borde coral), recomendación de auriculares, botón "Empezar a escuchar" (llama a `actions.start()` **en el gesto**), aviso de IA. En iOS, línea extra "Mantén la pantalla encendida mientras escuchas".
- **Estados diseñados:** `loading` (esqueleto con la forma de la tarjeta), `not_found` (ilustración + campo para el código con validación en vivo), `scheduled` (animación suave de anillos + "El tour empieza enseguida"), `ready`, `ended` (lleva al cierre), `full`, `unsupported` (copiar enlace + instrucciones), `offline`.
- **Detalle memorable:** al elegir idioma, el título del tour y los textos cambian al idioma elegido con un *cross-fade* de 220 ms, antes incluso de pulsar el botón.
- **Rendimiento:** sin `livekit-client` en este *chunk*.
- **Aceptación:** protocolo §3.0 aprobado en todos los estados; e2e `specs/ui/listener-join.spec.ts` (elige `fr`, ve textos en francés, pulsa y navega al reproductor en modo mock); **sync** `ui.listener.join`.

### C05 · Oyente: reproductor `/l/[code]/escuchar` [DEMO] [VÍDEO] · dom 29, 15:00

- **Archivos:** `src/app/(listener)/l/[code]/escuchar/page.tsx`, `src/features/listener/Player.tsx`, `PlayerHeader.tsx`, `PlayerControls.tsx`, `LanguageSheet.tsx`, `PocketMode.tsx`, `ResumeOverlay.tsx`, `PlayerBanners.tsx`, `usePlayerPrefs.ts` (tamaño de letra, alto contraste, "leer subtítulos": `localStorage`).
- **Pantalla:** maqueta de §9.5. Cabecera (estado, idioma con hoja inferior para cambiar, indicador de retraso de color con *tooltip* numérico), `CaptionStack` centrado (28 px por defecto, A−/A+ de 22 a 40), controles (play/pausa local, volumen, "Voz original de fondo", "No he entendido", modo bolsillo).
- **Estados diseñados:** `connecting` (onda que "respira"), `waiting_guide`, `live`, `audio_blocked` (capa a pantalla completa "Toca para activar el sonido"), `reconnecting` (banner ámbar; subtítulos se mantienen y se atenúan un 20 %), `degraded` (badge "Oyendo la voz original"), `captions_only`, `paused`, `backgrounded` (capa "Toca para seguir escuchando"), `offline`; transición a `ended` → cierre.
- **Modo bolsillo:** `#000` puro, solo la línea actual en `#6B7785` a 24 px, sin animaciones; un toque lo quita.
- **Detalle memorable:** las palabras entran una a una con el *fade* de 120 ms; cuando un parcial pasa a final, el color se "asienta" en 220 ms; al cambiar de idioma, los subtítulos hacen *cross-fade* y el punto de color del idioma recorre la cabecera.
- **Aceptación:** §3.0 aprobado en todos los estados, en claro, oscuro y "modo sol"; e2e `specs/ui/player.spec.ts` (mock `demo`: aparece texto en `caption-current`, cambiar idioma, activar modo bolsillo y salir, A+ cambia el tamaño); **sync** `ui.listener.player`.

### C06 · Oyente: pantalla de cierre [DEMO] [VÍDEO] · dom 29, 17:00

- **Archivos:** `src/features/listener/EndScreen.tsx`.
- **Pantalla:** "Gracias por venir" en su idioma (Instrument Serif), estrellas 1–5 grandes (animación de relleno), comentario opcional, "Dejar propina" (abre `tipUrl`) y "Escribir una reseña" (`reviewUrl`) solo si existen, estado de enviado ("¡Gracias!") y error de envío con reintento. Usa `apiClient.sendFeedback`.
- **Aceptación:** §3.0; e2e envía 5 estrellas en modo mock; **sync** `ui.listener.end`.

### C07 · Panel del proyector `/p/[sessionId]` — lo más espectacular [DEMO] [VÍDEO] · lun 30, 06:00

Esta pantalla es la que ve el jurado durante toda la demo. Tiene que impresionar a 5 metros y no fallar nunca.

- **Archivos:** `src/app/(projector)/p/[sessionId]/page.tsx`, `src/features/projector/{ProjectorShell,WaitingView,LiveView,SummaryView,Lane,StatsBar,CostSpotlight,DebugOverlay,ReplayBadge,useHotkeys}.tsx`.
- **Estado `waiting`** (mientras el jurado escanea):
  - Fondo `--bg` con un campo de anillos de señal concéntricos muy sutiles que laten desde el centro (SVG/CSS, 0,04 de opacidad, 8 s por ciclo) y el visualizador `aura` de Agents UI teñido de coral detrás del QR, reaccionando a un ruido suave (sin audio real).
  - `QrPanel hero`: QR al 60 % del alto, marco blanco, el código `OVIEDO` en mono de 96 px y la URL corta debajo; título del tour en Instrument Serif 72 px; frase "Sacad el móvil y escanead" en Atkinson 32 px.
  - A la derecha, contadores por idioma: al entrar cada oyente, su `SignalRings` emite un pulso y el número sube con `number-ticker`; el total aparece en grande.
- **Transición a `live`** (cuando el guía empieza a hablar o tecla `Q`): el QR viaja a la esquina inferior derecha con `layout` de Motion (FLIP, 600 ms), los cuatro carriles entran escalonados (80 ms) desde abajo con *fade*. Es el momento "wow": se ensaya con capturas en serie.
- **Estado `live`:** maqueta de §9.5 del briefing a 1920×1080:
  - 4 carriles en retícula de 4 columnas con 32 px de separación; cada uno con una línea superior de 4 px del color del idioma, endónimo, número de oyentes, `LagMeter` y una mini *sparkline* SVG del retraso de los últimos 60 s; cuerpo con `CaptionStack` a 40/52 px; el carril de español con la etiqueta "voz original".
  - Barra inferior: oyentes totales, idiomas, p95 de retraso global, `CostTicker` y QR en esquina.
  - `LiveDot` y tiempo transcurrido arriba a la derecha.
  - Si un idioma pasa a ámbar/rojo, solo su `LagMeter` cambia de color (nada parpadea en pantalla grande).
- **Tecla `C` — `CostSpotlight`:** capa de 6 s que oscurece el resto y muestra en el centro **"≈ 4 ¢"** (cifra real de `costUsd`) en 160 px, debajo "coste de traducción de este tour · 3 idiomas · N oyentes", y una comparación animada en barras: "Radioguías físicas para 30 personas: > 1.000 €" frente a "Radioguía: céntimos por tour" (cifras del plan de empresa); la barra de Radioguía casi no se ve, y esa es la gracia.
- **Estado `summary`:** tarjetas grandes con entrada escalonada: duración, oyentes por idioma (con sus colores), retraso medio y p95 por idioma, coste total, frases marcadas; titular "Visita terminada" en Instrument Serif.
- **Teclas:** `F` pantalla completa, `Q` QR grande/esquina, `C` coste, `D` capa de depuración (estado del worker, retraso por idioma, oyentes, `reconnectAttempt`, RTT; en mono, esquina superior izquierda), `S` resumen, `R` *replay* (llama a `actions.startReplay()`; muestra `ReplayBadge` permanente "Grabación del ensayo" en ámbar).
- **Robustez:** si se pierde la conexión, el proyector **no** muestra errores al jurado: mantiene los carriles, cambia el `LiveDot` a ámbar y solo la capa `D` lo explica. Estado `error` solo con la tecla `D` visible.
- **Rendimiento:** 60 fps en el portátil de la demo (comprobar con el panel de rendimiento de Chrome en una grabación de 30 s con el mock `demo` a `?speed=2`); sin re-render de los cuatro carriles por cada parcial (memorizar por carril).
- **Legibilidad:** probar a 1920×1080 y a 1280×720; texto mínimo 28 px a 720p; contraste AA en oscuro.
- **Aceptación:** §3.0 aprobado en `waiting`, transición, `live`, `CostSpotlight`, `summary`, `replay` y `D`; e2e `specs/ui/projector.spec.ts` (mock: `waiting` → `live` → `summary`, teclas `Q`, `C`, `S`); revisión de un humano en un proyector o TV real antes del martes; **sync** `ui.projector`.

### C08 · Guía: entrar y registrarse [DEMO] · dom 29, 08:30

- **Archivos:** `src/app/(auth)/entrar/page.tsx`, `registro/page.tsx`, `src/features/auth/*`.
- **Pantalla:** dos columnas en escritorio (formulario + panel con el logo animado y una cita del producto), una en móvil; validación en línea; estados `submitting`, `error_credentials`, `error_network`; redirección a `?next=`.
- **Aceptación:** §3.0; e2e de registro en modo mock; **sync** `ui.auth`.

### C09 · Guía: panel, asistente de tour y glosario [DEMO] · dom 29, 13:00

- **Archivos:** `src/app/(guide)/app/page.tsx`, `tours/nuevo/page.tsx`, `tours/[tourId]/page.tsx`, `src/features/guide/{Dashboard,TourCard,UsageMeter,TourWizard,StepDetails,StepLanguages,StepGlossary,GlossaryTable}.tsx`, `src/features/guide/copy.ts`.
- **Pantallas:** panel con tarjetas (estado vacío con `EmptyState` y "Usar el tour de ejemplo: Catedral de Oviedo"), medidor del plan; asistente de 3 pasos (§2.2 G3 del briefing) con `Stepper` animado, guardado automático con *toast* "Guardado"; tabla de glosario editable en línea (añadir, pegar lista, cargar términos de Oviedo, borrar con deshacer), validación de duplicados normalizados en el cliente.
- **Aceptación:** §3.0 en panel vacío y con datos, cada paso del asistente y la tabla con 23 términos; e2e: clonar el tour de ejemplo y añadir un término; **sync** `ui.guide.tours`.

### C10 · Guía: preparar emisión [DEMO] [VÍDEO] · dom 29, 19:00

- **Archivos:** `src/app/(guide)/app/tours/[tourId]/emitir/page.tsx`, `src/features/guide/{Preflight,PreflightRow,ShareQr}.tsx`.
- **Pantalla:** cinco comprobaciones de `state.checks` que pasan a verde una a una con un *check* dibujado; medidor de micro en vivo con "Di algo"; QR y código con "Pantalla completa", "Copiar enlace", "Compartir" (Web Share API); botón "Empezar a emitir" (`actions.goLive()`), deshabilitado hasta que las 4 primeras estén en `ok`.
- **Estados:** permiso denegado (instrucciones por navegador), micro sin señal, LiveKit sin conexión, worker no responde (reintentar), *wake lock* no disponible (aviso amarillo).
- **Aceptación:** §3.0 en todos los estados (`?mock=preflight`, `?mock=error`); **sync** `ui.guide.preflight`.

### C11 · Guía: consola en directo [DEMO] [VÍDEO] · lun 30, 01:00

- **Archivos:** `src/app/(guide)/app/directo/[sessionId]/page.tsx`, `src/features/guide/{LiveConsole,LangRow,LagAlert,SourceCaption,QrSheet,EndDialog}.tsx`.
- **Pantalla:** §2.2 G5 y §9.5 del briefing, en 390×844 sin *scroll*: `MicButton` central con el total de oyentes debajo, fila por idioma (`LangChip`, oyentes, `LagMeter`, `SpeakingWave` cuando `speaking`, modo), banner "Haz una pausa breve" cuando `session.alert === 'lag_high'`, línea de lo que entiende el sistema en español, contador de frases marcadas, botones "Mostrar QR", "Escuchar un idioma", "Pausar", "Terminar tour" (diálogo de confirmación).
- **Estados:** `connecting`, `live`, `mic_muted`, `paused`, `reconnecting`, `worker_down` (banner rojo: "Los oyentes oyen tu voz original"), `ending`, `ended` → resumen.
- **Detalle memorable:** cuando la traducción de un idioma termina de sonar, su onda se apaga suavemente; así el guía "ve" cuándo puede seguir.
- **Aceptación:** §3.0 en todos los estados; e2e con mock `live` y `worker_down`; **sync** `ui.guide.console`.

### C12 · Guía: resumen de la sesión [DEMO] · lun 30, 15:00

- **Archivos:** `src/app/(guide)/app/sesiones/[sessionId]/page.tsx`, `src/features/guide/{SessionSummary,LagChart,FeedbackList}.tsx`.
- **Pantalla:** cifras grandes (duración, oyentes por idioma, retraso p50/p95 por idioma, coste), gráfico SVG propio del retraso por idioma en el tiempo (sin librería), valoraciones (media y comentarios), "Volver al panel".
- **Aceptación:** §3.0 con `?mock=summary` y con datos reales cuando A tenga `api.metrics`; **sync** `ui.guide.summary`.

### C13 · Landing `/` [DEMO en versión corta; completa EXTRA] · lun 30, 11:00 (corta) · mar 1 (completa)

- **Archivos:** `src/app/(marketing)/page.tsx`, `src/features/marketing/{Hero,PhoneMock,HowItWorks,ForWho,CostCompare,Pricing,Faq,Footer}.tsx`, `src/app/(marketing)/opengraph-image.tsx`.
- **Versión corta [DEMO]:** *hero* ("Un guía, todos los idiomas, cero aparatos.", subtítulo, CTA "Probar con un tour" → `/registro` y "Ver cómo funciona"), móvil dibujado en CSS con subtítulos que alternan entre 4 idiomas (`blur-fade`), "Cómo funciona" en 3 pasos con `animated-beam` (guía → nube → móviles) y precios (planes del plan de empresa).
- **Versión completa [EXTRA]:** "Para quién" (4 tarjetas), comparación de costes, FAQ, pie, imagen OG.
- **Rendimiento:** LCP < 1,5 s en 4G simulado; Lighthouse ≥ 90.
- **Aceptación:** §3.0; **sync** `ui.landing`.

### C14 · Privacidad, 404 y error global [DEMO] · lun 30, 16:00

- **Archivos:** `src/app/(marketing)/privacidad/page.tsx` (C redacta el texto a partir de §11 del briefing: encargados del tratamiento, qué no se guarda, aviso de IA, contacto en blanco para que lo rellene un humano), `src/app/not-found.tsx`, `src/app/error.tsx`.
- **Aceptación:** §3.0 (rápido); **sync** `ui.legal`.

### C15 · Accesibilidad y rendimiento [DEMO] · mar 1, 12:00

- **Pasos:** Lighthouse móvil en `/`, `/l/OVIEDO` y `/l/OVIEDO/escuchar` (≥ 90 rendimiento, 100 accesibilidad); revisión con `browser_snapshot` del orden de foco y nombres accesibles en todas las pantallas; `prefers-reduced-motion` en todas; tamaño de letra máximo sin desbordes; lectura de subtítulos opcional con `aria-live="polite"`; tamaño del *bundle* de `/l/[code]` < 150 KB (informe de `next build`).
- **Aceptación:** informe en el PR con las cifras; **sync** `ui.a11y`.

### C16 · Pulido para el vídeo [DEMO] · lun 30, 08:00–13:00

- Recorrer el guion del vídeo (README §5, lunes) en modo mock con los subtítulos reales de B (`fixtures.captions.real`, si ya están): landing → registro → tour de ejemplo → emitir → consola, y en paralelo oyente en 3 idiomas y proyector. Corregir todo lo que se vea "a medio hacer" en esos recorridos. Sin funciones nuevas.
- **Aceptación:** **sync** `ui.video-ready` antes de las 13:00 del lunes.

### C17 · [EXTRA] PWA

- `src/app/manifest.ts`, iconos (`icon.tsx`, `apple-icon`), color de tema, pantalla de "sin conexión" para la consola; instalación en Android e iOS.

### C18 · [EXTRA] Vista previa de voces, importar CSV, descargar transcripción, vibración

- UI de A19/B19 cuando existan (`worker.voices`, endpoints de A); `navigator.vibrate` en la alerta de retraso en Android.

---

## 5. Flujo de git

Igual que el plan A §4, con estos nombres:

```bash
git worktree add ../radioguia-C origin/main -b feat/C-00-setup
cd ../radioguia-C && pnpm install
# en la sesión de Claude Code de este worktree, una vez:
#   /plugin install frontend-design@claude-plugins-official   (si no está ya por .claude/settings.json)
#   claude mcp list  → deben aparecer playwright, playwright-mobile y shadcn
# por tarea:
git fetch origin && git switch -c feat/C-05-reproductor origin/main
pnpm dev:mock          # revisión visual con Playwright MCP (§3.0)
# … commits pequeños …
gh pr list --label contract-change --state open
git fetch origin && git rebase origin/main
pnpm install && pnpm typecheck && pnpm lint && pnpm test && pnpm e2e
# status/C.json: currentTask, done += "C05", ready["ui.listener.player"]
git push -u origin feat/C-05-reproductor
gh pr create --fill --label C --label demo-critical --title "C05 · Reproductor del oyente"   # cuerpo con la revisión §3.0
gh pr merge --auto --squash        # o scripts/merge-when-green.sh <n>
gh pr checks --watch
```

- Para añadir componentes de shadcn o de los registros: `pnpm dlx shadcn@latest add …` dentro de `apps/web` (genera ficheros en `src/components/`, tuyos). Si añade dependencias a `apps/web/package.json`, es un fichero compartido: rebasa justo antes del PR y resuelve el *lockfile* como en el plan A §4.2.
- Nunca *force push* a `main`, nunca saltarse la CI.
- Contratos: si una pantalla necesita un campo nuevo en `ListenerState`/`GuideState`/`ProjectorState`, PR `contract/*` según el plan A §4.3; mientras se aprueba, la pantalla muestra el estado sin ese dato.

---

## 6. Puntos de sincronización

| Clave en `status/C.json` | Tarea | Para quién |
| --- | --- | --- |
| `ui.foundation`, `ui.components`, `ui.i18n` | C01–C03 | — (progreso) |
| `ui.testids` | C04 (primera pantalla con selectores) | A: copia la lista a `e2e/harness/testids.ts` y quita los `fixme` |
| `ui.listener.join`, `ui.listener.player`, `ui.listener.end` | C04–C06 | A: e2e del oyente; humanos: pruebas en móviles |
| `ui.projector` | C07 | Integración, ensayos |
| `ui.auth`, `ui.guide.tours`, `ui.guide.preflight`, `ui.guide.console`, `ui.guide.summary` | C08–C12 | A: e2e del guía |
| `ui.video-ready` | C16 | Humanos: grabar el vídeo |
| `ui.landing`, `ui.legal`, `ui.a11y` | C13–C15 | Integración |

**De qué depende C** (comprobar con `git show origin/main:docs/plans/status/A.json | jq -r '.ready|keys[]'`):

| Clave | Qué cambia para C |
| --- | --- |
| A `client.http` | Probar las pantallas del guía con `NEXT_PUBLIC_MOCK_API=0` y datos del *seed* |
| A `realtime.listener`, `.guide`, `.projector` | Repetir la revisión §3.0 de esas pantallas con `NEXT_PUBLIC_MOCK_REALTIME=0` en local (LiveKit de Docker + `mock-translator`) y corregir diferencias de ritmo real |
| A `realtime.reconnect` | Revisar `reconnecting`/`backgrounded` con cortes reales (`context.setOffline`) |
| A `deploy.staging` | Revisar en la URL de producción en un móvil real (con un humano) |
| B `fixtures.captions.real` | Repasar subtítulos largos/cortos reales en proyector y reproductor (C16) |

---

## 7. Definición de terminado (martes 1/12, 23:59)

- [ ] C01–C16 mezcladas (C17–C18 opcionales), cada pantalla con su revisión §3.0 en el PR.
- [ ] Todas las pantallas en móvil (390 y 412) y escritorio (1440; proyector a 1920 y 1280), claro y oscuro, con todos sus estados.
- [ ] Lighthouse: ≥ 90 rendimiento y 100 accesibilidad en landing, entrada y reproductor.
- [ ] `docs/design/DEBT.md` sin elementos de prioridad alta.
- [ ] El proyector aguanta 10 minutos con el mock `demo` a `?speed=2` a 60 fps sin fugas de memoria visibles.

**Demo verificable de C:** con `pnpm dev:mock`, abrir en un portátil `/p/x?mock=waiting` a pantalla completa y en tres móviles (o tres ventanas de Playwright en modo iPhone) `/l/OVIEDO?mock=demo` en inglés, francés y alemán: el proyector pasa de `waiting` a `live` con la transición del QR, los carriles muestran los subtítulos, `C` muestra el coste y `S` el resumen; ninguna pantalla muestra un estado sin diseñar.

---

## 8. Si te atascas

Mismas reglas que el plan A §7 (45 minutos o dos enfoques; carpeta ajena; contrato; clave que falta): entrada en la sección **C** de `docs/plans/BLOCKERS.md`, `gh issue create --label blocker --label C`, y siguiente pantalla.

Casos típicos:
- **Un *hook* no da un dato que necesitas:** no hables con LiveKit desde `features/`; PR `contract/*` o issue `needs-A`, y muestra la pantalla sin ese dato.
- **Una pantalla no llega a 4 en algún criterio tras 3 rondas:** a `docs/design/DEBT.md` y sigue; los humanos deciden en la integración.
- **Un componente de registro (Magic UI, Agents UI) no se instala o no encaja:** hazlo a mano con Motion y los tokens, y apúntalo en DECISIONS.
- **Una fuente no carga en `next/font/google`:** `next/font/local` con los ficheros de Google Fonts en `src/fonts/`.

**Orden de recorte si vas tarde** (sin romper nada): C18 → C17 → landing completa (queda la corta) → gráfico del resumen (C12 con solo cifras) → asistente de tour reducido a una pantalla (los datos del *seed* bastan para la demo) → registro (la demo usa el usuario del *seed*). **Nunca recortar:** C04, C05, C06, C07, C10, C11 y el protocolo §3.0 en ellas.
