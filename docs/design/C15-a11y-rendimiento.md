# C15 · Accesibilidad y rendimiento — informe (30/11)

Medido sobre `next build` + `next start` (modo `NEXT_PUBLIC_MOCK_API=1`, tiempo real con el driver de LiveKit en el oyente), Lighthouse 12 móvil (Chromium de Playwright, sin GPU), en la máquina del Humano 1.

## Lighthouse móvil

| Ruta | Rendimiento | Accesibilidad | FCP | LCP | TBT |
| --- | --- | --- | --- | --- | --- |
| `/` | 74 | **100** | 1,1 s | 3,6 s | 290 ms |
| `/l/OVIEDO` | 67–70 | **100** | 1,1 s | 3,2 s | 500–700 ms |
| `/l/OVIEDO/escuchar` | 49–55 | **100** | 1,1 s | 5,3 s | 520–800 ms |

Objetivo: ≥ 90 / 100. **Accesibilidad cumplida; rendimiento no.**

## JS inicial (suma gzip de los `<script>` del HTML)

| Ruta | Antes de C15 | Después |
| --- | --- | --- |
| `/l/OVIEDO` | ≈ 480 KB (con `livekit-client`, 147 KB) | **312 KB** (sin LiveKit ni zod) |
| `/l/OVIEDO/escuchar` | — | 376 KB |
| `/` | ≈ 316 KB | 297 KB |

Objetivo de `/l/[code]`: < 150 KB. **No cumplido**: la base de cualquier página (React 19 + Next 16 + Motion + Radix/sonner del layout) ya ronda los 300 KB.

## Qué se ha hecho

- **LiveKit fuera del JS inicial del oyente.** `@radioguia/realtime-client` importaba el driver de LiveKit de forma estática. Ahora el único módulo que lo importa es `features/listener/RealtimeListener.tsx`, que `ListenerSession` carga con `import()` cuando la página ya está pintada (en el reproductor y en modo simulado, enseguida). Hasta entonces el estado sale de `GET /api/v1/join/:code` (sin zod). Si el oyente pulsa antes de que cargue, se empieza al llegar.
- **zod fuera del camino del oyente**: la marca usa copias de `LANG_META`, `LAG` y el patrón del código (`components/brand/constants.ts`), con un test que comprueba que coinciden con los contratos.
- **Accesibilidad**: el *thumb* del volumen tenía el nombre en la raíz del slider, no en el elemento con `role="slider"` → ahora en el *thumb*; en el móvil de la landing la línea anterior iba al 40 % de opacidad (2,4:1) → `--text-muted`, y el primer cambio de idioma llega a los 5 s (no se mide texto a medio fundido).
- Revisado con el árbol de accesibilidad: nombres de botones (micro, idioma, A−/A+, bolsillo, lectura, estrellas), orden de foco, `aria-live` de subtítulos (solo finales y solo con "leer en voz alta"), `<html lang>` del oyente, `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` + bucles que se paran), A+ hasta 40 px sin desbordes (e2e del reproductor).

## Probado y descartado

- `LazyMotion` + `m.*` con las *features* cargadas aparte: el JS inicial no bajó (el núcleo de Motion entra igual por `useSpring`, `useInView`… del `NumberTicker` y otros). Revertido.

## Siguientes pasos (DEBT.md)

1. Sacar del layout raíz lo que no hace falta en el oyente: `Toaster`, `TooltipProvider` y `MotionConfig` en layouts por zona.
2. Cargar las fuentes con menos pesos (Atkinson 400/600, Mono 400) y `preload` solo de la de títulos.
3. A: que los drivers de `realtime-client` se carguen con `import()` dentro del hook (así lo aprovechan también guía y proyector).
4. Medir de nuevo sobre la URL de *staging* (Vercel con compresión Brotli y CDN) antes de cerrar.
