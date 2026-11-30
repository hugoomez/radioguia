# Sistema de diseño de Radioguía — "Señal sobre piedra"

> Documento vivo. Dueño: **C · PRODUCT-UI** (lo amplía con cada componente). Fuente: `docs/BRIEFING.md` §9.
> **Banco visual:** [`/design`](http://localhost:3000/design) (en desarrollo; en producción `?k=DESIGN_KEY`).
> **Código:** tokens en `apps/web/src/styles/tokens.css`; mapeo a shadcn en `apps/web/src/app/globals.css`.
> Un test (`apps/web/src/styles/tokens.test.ts`) comprueba que cada token (--nombre) citado en este documento existe en el CSS.

---

## 1. Principios

1. **Señal sobre piedra.** La calidez de la piedra arenisca del casco antiguo de Oviedo y la precisión de una señal de radio. Noche cantábrica, piedra cálida y una luz coral de "EN DIRECTO".
2. **Un solo motivo gráfico:** anillos concéntricos que se expanden (la señal) y la onda de voz. Aparecen en el botón del micro, en los contadores de oyentes y en la landing. Nada más.
3. **Legible al sol.** Tipografía generosa, contraste AA como mínimo, modo "sol" claro de alto contraste para exteriores.
4. **Una acción principal por pantalla**, en `--signal`. Todo lo demás es secundario.
5. **Serena y segura:** grandes márgenes, pocos colores y todos con significado.

**Prohibido:** degradados morados · *glassmorphism* generalizado · emojis en la interfaz · banderas para idiomas (siempre endónimos: English, Français, Deutsch…) · ilustraciones de stock · sombras exageradas · más de dos animaciones simultáneas en pantalla · texto gris claro sobre blanco · "Lorem ipsum" o cualquier texto de relleno.

## 2. Tokens

Oscuro por defecto (sin atributo o `data-theme="dark"`); claro ("modo sol") con `data-theme="light"`. Cambia el tema `next-themes` (`attribute="data-theme"`, por defecto `system`). Guía y proyector: oscuro por defecto. Oyente: sigue al sistema.

| Token CSS | Utilidad Tailwind | Oscuro | Claro | Uso |
| --- | --- | --- | --- | --- |
| `--bg` | `bg-bg` | `#0A1420` | `#F7F3EC` | Fondo de página |
| `--surface` | `bg-surface` | `#111D2B` | `#FFFFFF` | Tarjetas |
| `--surface-2` | `bg-surface-2` | `#172636` | `#EFE9DF` | Elevación, zonas hundidas |
| `--line` | `border-line` | `#22344A` | `#DDD4C6` | Bordes y separadores |
| `--text` | `text-text` | `#EEF2F6` | `#0A1420` | Texto principal |
| `--text-muted` | `text-text-muted` | `#93A4B6` | `#52606E` | Texto secundario (≥ 4,5:1) |
| `--signal` | `bg-signal`, `text-signal` | `#FF6B3D` | `#C74116` ¹ | **Solo** "EN DIRECTO" y la acción principal |
| `--on-signal` | `text-on-signal` | `#0A1420` | `#FFFFFF` | Texto sobre `--signal` |
| `--stone` | `text-stone` | `#D9C3A0` | `#80612F` ¹ | Acentos cálidos, títulos de la landing |
| `--ok` | `text-ok` | `#5FD39A` | `#107244` ¹ | Retraso verde (< 2,5 s) |
| `--warn` | `text-warn` | `#F5B83D` | `#8F5B00` ¹ | Ámbar (2,5–4,5 s), reconexión |
| `--bad` | `text-bad` | `#FF5468` | `#C21B33` | Rojo (> 4,5 s), errores, "Terminar tour" |
| `--lang-es` | `bg-lang-es` | `#FF8A65` | `#C2471E` | Carril español |
| `--lang-en` | `bg-lang-en` | `#6CB4FF` | `#1D63B8` | Inglés |
| `--lang-fr` | `bg-lang-fr` | `#C59BFF` | `#6F3FC4` | Francés |
| `--lang-de` | `bg-lang-de` | `#FFD166` | `#8C6500` | Alemán |
| `--lang-it` | `bg-lang-it` | `#5BE0B3` | `#0F7C5A` | Italiano |
| `--lang-pt` | `bg-lang-pt` | `#F78FB3` | `#A62D5C` | Portugués |

¹ **Ajustado en C01 para cumplir AA** (lo comprueba `apps/web/src/styles/contrast.test.ts` con la fórmula WCAG 2.2). Valores del briefing y motivo:

| Token (claro) | Briefing | Ahora | Por qué |
| --- | --- | --- | --- |
| `--signal` | `#E04E1F` | `#C74116` | Texto blanco sobre el botón principal: 3,98:1 → 5,00:1; "EN DIRECTO" sobre `--bg`: 3,60:1 → 4,52:1 |
| `--stone` | `#8A6A3B` | `#80612F` | Sobre `--surface-2`: 4,14:1 → 4,74:1 |
| `--ok` | `#127A4A` | `#107244` | Cifra de retraso sobre `--surface-2`: 4,45:1 → 4,95:1 |
| `--warn` | `#9A6200` | `#8F5B00` | Sobre `--surface-2`: 4,22:1 → 4,75:1 |

Pares que se comprueban: texto (`--text`, `--text-muted`, `--ok`, `--warn`, `--bad`, `--stone`) sobre `--bg`, `--surface` y `--surface-2` ≥ 4,5:1; `--signal` como texto sobre `--bg` y `--surface` ≥ 4,5:1; `--on-signal` sobre `--signal` ≥ 4,5:1; colores de idioma (no son texto) sobre los tres fondos ≥ 3:1.

### 2.2 Tema en la revisión

`?theme=dark|light` en cualquier URL fuerza el tema sin guardarlo (lo usan las capturas y la revisión §10). Sin parámetro: guía (`/app`, `/entrar`, `/registro`) y proyector (`/p`) en oscuro; el resto sigue al sistema.

Otros tokens:

| Token | Valor | Utilidad |
| --- | --- | --- |
| `--radius-sm` | 8px | `rounded-sm` |
| `--radius` | 14px | `rounded-md` (y la base de shadcn) |
| `--radius-lg` | 22px | `rounded-lg` |
| `--radius-full` | 999px | `rounded-full` |
| `--line-strong` | oscuro `#30465F`; claro `#C8BBA6` | `border-line-strong`: borde al pasar el ratón (no es texto) |
| `--highlight` | oscuro `rgb(255 255 255 / .05)`; claro `rgb(255 255 255 / .9)` | utilidad `raised`: canto de luz de 1 px arriba en tarjetas, paneles y botones secundarios (C20). No es una sombra |
| `--shadow` | oscuro `0 8px 30px rgb(0 0 0 / .25)`; claro `0 6px 24px rgb(10 20 32 / .08)` | `shadow-card` (la **única** sombra) |
| `--dur-fast` | 120ms | `duration-(--dur-fast)` |
| `--dur` | 220ms | `duration-(--dur)` |
| `--dur-slow` | 600ms | `duration-(--dur-slow)` |
| `--ease` | `cubic-bezier(.2,.8,.2,1)` | `ease-signal` |

**Reglas de uso**
- `--signal` solo para "EN DIRECTO" y la acción principal. Nunca para decorar.
- Los colores de estado (`--ok`, `--warn`, `--bad`) siempre acompañados de texto o cifra: el color nunca es la única señal.
- shadcn: `--background`, `--foreground`, `--primary`, `--muted-foreground`, `--border`, `--ring`… están mapeados a los tokens de arriba (`--primary` = `--signal`, `--muted-foreground` = `--text-muted`). Puedes usar las utilidades de shadcn (`bg-primary`, `text-muted-foreground`) o las nuestras: son el mismo color. En componentes de marca, preferir las nuestras.

## 3. Tipografía

| Familia | Variable | Utilidad | Para qué |
| --- | --- | --- | --- |
| Instrument Serif (400, normal e itálica) | `--font-display` | `font-display` | Landing, títulos de tour, proyector. Interlineado 1,05 |
| Atkinson Hyperlegible Next (200–800) | `--font-sans` | `font-sans` (por defecto) | UI y subtítulos |
| JetBrains Mono | `--font-mono` | `font-mono` + `tabular` | Cifras y métricas (las cifras no "bailan") |

Escala con nombre (utilidad `text-<nombre>`, tamaño/interlineado en px):

| Nombre | Tamaño | Familia | Uso |
| --- | --- | --- | --- |
| `display-xl` | 96/100 | display | Titular de la landing, QR del proyector |
| `display-l` | 64/68 | display | Títulos de sección de la landing, resumen del proyector |
| `display-m` | 40/44 | display | Título del tour (oyente: 36 px permitido con `text-[36px]/[40px]`) |
| `title` | 24/30 | sans | Títulos de tarjeta y de pantalla en la app |
| `body` | 16/24 | sans | Texto corriente |
| `small` | 14/20 | sans | Ayudas, notas legales, etiquetas |
| `caption-mobile` | 28/36 | sans | Subtítulo actual en el móvil (ajustable 22–40 con A−/A+) |
| `caption-projector` | 40/52 | sans | Subtítulos del proyector |
| métrica | 13–64 | mono | `font-mono tabular` + `text-small`, `text-title`, `text-display-m`… |

Pesos: 400 para texto; 600–700 solo para la acción principal y números destacados. Nunca más de dos pesos en un mismo bloque. `font-display: swap`.

## 4. Espaciado y retícula

- Todo en múltiplos de 4 px (escala de Tailwind: `p-1` = 4 px).
- Márgenes laterales en móvil: 20 px (`px-5`, `--page-margin-mobile`).
- Ancho máximo de lectura: 640 px (`max-w-(--reading-max)`).
- Proyector (1920×1080): retícula de 4 columnas con 32 px de separación (`grid-cols-4 gap-(--projector-gap)`).
- Objetivos táctiles ≥ 48×48 px; botón principal del oyente 56 px de alto; botones de idioma 64 px.

## 5. Color de idiomas

El color de cada idioma (`--lang-xx`) identifica el idioma, **nunca** es fondo de texto:
- `LangChip`: punto de 10 px del color del idioma junto al endónimo.
- Carril del proyector (`CaptionLane`): borde superior de 4 px del color del idioma.
- `SignalRings`: anillo del color del idioma.
- Gráficos del resumen: línea del color del idioma.

## 6. Movimiento

Biblioteca: Motion (`motion/react`). Valores exactos (§9.6):

| Dónde | Qué | `transition` de Motion |
| --- | --- | --- |
| Entrada de pantalla | *fade* + 8 px hacia arriba, escalonado 40 ms por bloque | `{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1], delay: i * 0.04 }` |
| Palabra nueva de subtítulo | opacidad 0→1 + `y: 2 → 0` | `{ duration: 0.12, delay: i * 0.02 }` |
| Parcial → final | color `--text-muted` → `--text` | `{ duration: 0.22 }` |
| Nuevo oyente | anillo crece + `NumberTicker` | `{ type: 'spring', stiffness: 400, damping: 32 }` (~500 ms) |
| QR del proyector a la esquina | `layout` (FLIP) | `{ layout: { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] } }` |
| `LiveDot` | pulso del anillo | `{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }` |
| `MicButton` | anillo VU | tiempo real (`requestAnimationFrame`, sin `transition`) |
| Cambio de idioma | *cross-fade* del bloque de subtítulos | `AnimatePresence` + `{ duration: 0.22 }` |
| Resumen | tarjetas escalonadas + `NumberTicker` | `{ delay: i * 0.08 }`, 1,2 s en total |

- Solo se animan `transform` y `opacity` (nunca `width`, `height`, `top`, `left`).
- Máximo dos animaciones simultáneas en pantalla.
- `prefers-reduced-motion: reduce`: sin desplazamientos ni pulsos, solo opacidad ≤ 120 ms. En Motion: `useReducedMotion()` o `<MotionConfig reducedMotion="user">`. `globals.css` ya acorta las animaciones CSS.

## 7. Componentes base

Ruta prevista: `apps/web/src/components/brand/`. Primitivas shadcn en `src/components/ui/`; visualizadores en `src/components/agents-ui/`.

Todos en `apps/web/src/components/brand/` (importar de `@/components/brand`), con sus estados en `/design` y tests en `brand.test.tsx`.

| Componente | Props | Estados | Notas |
| --- | --- | --- | --- |
| `Logo` | `animated?`, `className` | claro/oscuro; arcos dibujados en 600 ms | La tilde de la í son tres arcos en `--stone` (el coral queda para EN DIRECTO). Tamaño por `font-size` |
| `LiveDot` | `state: 'live' \| 'paused' \| 'reconnecting'`, `label?` (`null` = solo punto), `size?` | live (coral, pulso 1,6 s), paused (gris), reconnecting (ámbar, parpadeo 2 s) | `label` traducido fuera |
| `MicButton` | `level` (0..1), `state: 'on' \| 'muted' \| 'disabled' \| 'error'`, `onToggle`, `label?` | on, muted (tachado), disabled, error | 120 px; anillo VU por `requestAnimationFrame` sin re-render; `aria-pressed` = silenciado |
| `SignalRings` | `rings: { lang, listeners }[]`, `size?` | spring al crecer, pulso al entrar un oyente, discontinuo con 0 | Radio `base + k·log2(1+n)`, separados ≥ 9 px (`ringRadii`); se anima la escala, no `r` |
| `LangChip` | `lang`, `selected?`, `disabled?`, `count?`, `hint?`, `size: 'sm' \| 'md' \| 'lg'`, `onClick?` | selected (borde coral 2 px), disabled, count | Con `onClick`, botón con `aria-pressed`; sin él, etiqueta. `lg` = 64 px (selector del oyente) |
| `LagMeter` | `lagMs: number \| null`, `size?`, `showValue?`, `label?` | idle, ok, warn, bad | 10 tramos de 600 ms + cifra mono "1,8 s"; `role="meter"`. `lagMs ≤ 0` = sin datos ("—"), no "0,0 s" en verde |
| `SpeakingWave` | `active`, `lang`, `label?` | on (oscila), off (se apaga en 600 ms) | Hecha con Motion: el visualizador de Agents UI no acepta variables CSS |
| `CaptionLine` | `line`, `animate?`, `history?` | partial (`--text-muted`), final (`--text`, 220 ms), skipped (cursiva + icono) | Clave por (seq, posición): las palabras pintadas no se reaniman. Las anteriores (`history`) siempre en `--text-muted`, para que la actual destaque aunque sea parcial |
| `CaptionStack` | `current`, `history`, `size` (px), `live?`, `dim?`, `currentTestId?`, `placeholder?` | actual + 3 anteriores (1 / 0,85 / 0,55 / 0,3; C20: la penúltima legible), atenuado 20 % | `layout` de Motion; la más antigua se desvanece por arriba (máscara) |
| `CaptionLane` | `lane: LaneState`, `aside?`, `captionSize?`, textos | cabecera (línea de 4 px del idioma, endónimo, oyentes, `LagMeter` o "voz original") + `CaptionStack` | Memorizado por carril |
| `QrPanel` | `joinCode`, `joinUrl`, `variant: 'hero' \| 'sheet' \| 'corner'`, `layoutId?`, `qrSize?` | hero, sheet, corner | QR propio desde `qrcode` (rachas en un `path`), siempre negro sobre blanco; `layoutId` para el FLIP del proyector |
| `StatusBanner` | `tone: 'info' \| 'warn' \| 'error'`, `title?`, `children`, `action?` | info, warn, error | El color va en el borde y el icono; el texto en `--text`. Error = `role="alert"` |
| `CostTicker` | `usd`, `approx?` | — | "≈ 3,1 ¢"; una cifra decimal por debajo de 10 ¢ |
| `PocketMode` | `line`, `onWake`, `hint?`, `label?` | capa `#000`, línea en `#6B7785` a 24 px | Sin animaciones; un toque o una tecla la quita |
| `EmptyState` | `title`, `description?`, `action?` | — | Ilustración propia `CathedralMark` (torre con aguja, pórtico, nave y arcos de señal) en `--stone` |

Formatos (`format.ts`): `formatLag` ("1,8 s"), `formatCents` ("3,1 ¢"), `formatElapsed` ("01:12"), `lagLevel` (umbrales `LAG`), `endonym`, `langColor`.

Primitivas shadcn instaladas: `button`, `card`, `dialog`, `sheet`, `drawer`, `tabs`, `input`, `textarea`, `select`, `switch`, `slider`, `badge`, `tooltip`, `sonner`, `table`, `field` (sustituye a `form`), `skeleton`, `progress`, `toggle-group`, `dropdown-menu`, `label`, `separator`, `avatar`.

## 8. Estados obligatorios de cualquier pantalla

| Estado | Cómo se diseña |
| --- | --- |
| Vacío | `EmptyState` con título que invita a actuar y una acción ("Crea tu primer tour en un minuto") |
| Cargando | Esqueleto (`skeleton`) con la forma del contenido. **Nunca** *spinner* a pantalla completa, salvo la conexión de audio del oyente (onda) |
| Error recuperable | `StatusBanner` `warn`/`error` con qué pasa y qué hacer; el contenido previo se conserva |
| Error fatal | Pantalla propia con título humano, explicación breve y una acción (reintentar, volver, escribir el código) |
| Sin conexión | Banner rojo "Sin conexión"; reintento automático al volver `online` |

## 9. Accesibilidad (lista de comprobación)

- [ ] Contraste ≥ 4,5:1 en texto y ≥ 3:1 en componentes (WCAG 2.2 AA), en claro y oscuro.
- [ ] Objetivos táctiles ≥ 48×48 px.
- [ ] Foco visible: anillo `--signal` de 2 px con 2 px de separación (ya global en `globals.css`).
- [ ] Subtítulos con tamaño ajustable (A−/A+, 22–40 px, guardado en `localStorage`) y opción de alto contraste (blanco sobre negro o negro sobre blanco puro).
- [ ] Zona de subtítulos con `aria-live="off"` por defecto; interruptor "Leer subtítulos en voz alta" que la cambia a `polite` solo para finales.
- [ ] `<html lang>` = idioma del oyente.
- [ ] Nada depende solo del color (`LagMeter` con cifra y tramos; modos con texto).
- [ ] Botones con nombre accesible (iconos con `aria-label`); orden de tabulación lógico.
- [ ] `prefers-reduced-motion` respetado.
- [ ] Lighthouse móvil: 100 en accesibilidad en `/` y `/l/[code]`.

## 10. Revisión visual

Protocolo completo en `docs/plans/C-PRODUCT-UI.md` §3.0 (intención de diseño → implementación → capturas con Playwright MCP en iPhone 15, Pixel 7, 1440×900 y 1920×1080, claro y oscuro, cada estado `?mock=` → crítica puntuada → corrección). Lista de §9.8 del briefing, que se pasa en cada PR de UI:

1. Capturas (iPhone 15, Pixel 7, 1920×1080) en claro y oscuro, sin desbordes ni texto cortado.
2. Ningún texto de relleno; todos los textos en el idioma correcto.
3. Jerarquía clara: una sola acción principal por pantalla.
4. Estados vacío, cargando y error diseñados.
5. Contraste verificado (`browser_snapshot` de Playwright MCP) y a ojo al 50 % de brillo.
6. Animaciones solo las de §6; probadas con `prefers-reduced-motion`.
7. Lighthouse móvil ≥ 90 en rendimiento y 100 en accesibilidad en `/` y `/l/[code]`.
8. `/l/[code]`: < 150 KB de JS inicial (LiveKit se carga con `import()` al pulsar "Empezar a escuchar").

## 11. Tono de los textos

Cercano y breve, **de tú** en español; en otros idiomas el registro equivalente (informal en inglés, *vous* en francés, *Sie* en alemán). Frases cortas, sin jerga técnica.

| Bien | Mal | Por qué |
| --- | --- | --- |
| Reconectando… | ICE restart en curso | Sin jerga técnica |
| El guía empezará en un momento | Esperando a que se publique la pista guide-mic | Habla de personas, no de pistas |
| No encontramos este tour | Error 404: recurso no encontrado | Humano y concreto |
| Toca para activar el sonido | Autoplay bloqueado por el navegador | Dice qué hacer |
| Haz una pausa breve: la traducción va con retraso | Latencia p95 superior al umbral | Acción clara para el guía |
| Ponte los auriculares | Se recomienda el uso de dispositivos de audio personales | Breve, de tú |
| La traducción se genera automáticamente con IA | Este servicio utiliza modelos de inteligencia artificial generativa | Transparencia sin rodeos |
| El grupo está completo | SESSION_FULL | Nunca códigos internos |
| Crea tu primer tour en un minuto | No hay datos | Los vacíos invitan a actuar |
| Gracias por venir | Sesión finalizada correctamente | Cálido al cerrar |
