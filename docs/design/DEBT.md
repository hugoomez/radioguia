# Deuda de diseño

> Dueño: C · PRODUCT-UI. Lo que no llega a 4 en algún criterio del protocolo de revisión (plan C §3.0) tras 3 rondas,
> o lo que se deja para después a sabiendas. Prioridad: **alta** (se nota en la demo o en el vídeo) · **media** · **baja**.
> Al cerrar un elemento, se borra la fila y se cita el PR en el mensaje del commit.

| Pantalla / componente | Problema | Prioridad | Desde |
| --- | --- | --- | --- |
| Proyector | El aura de Agents UI (WebGL) detrás del QR no se ve en las capturas sin GPU; revisar en el portátil de la demo y, si va lento, quitarla (`WaitingView`). | media | 30/11 |
| Proyector | Revisión en un proyector o TV real a 1920×1080 y 1280×720 (legibilidad a 5 m). | alta (humanos) | 30/11 |
| Proyector | La capa `D` no muestra RTT ni intentos de reconexión: `ProjectorState` no los da. | baja | 30/11 |
| Resumen del guía | El gráfico de retraso en el tiempo solo existe en modo simulado hasta que A exponga la serie (`api.metrics`). | baja | 30/11 |
| Asistente de tour | Falta el selector de voz con "Escuchar muestra" (G3) → C18. | baja | 30/11 |
| Landing | Versión completa (para quién, comparación de costes, FAQ, imagen OG) sin hacer; precios a confirmar por un humano. | media | 30/11 |
| Oyente | Revisión en móviles reales (iPhone con Safari y Android con Chrome), sobre todo `audio_blocked` y `backgrounded`. | alta (humanos) | 30/11 |
| Rendimiento | Lighthouse móvil 49–74 (objetivo ≥ 90) y JS inicial de `/l/[code]` 312 KB gzip (objetivo < 150). Plan en `docs/design/C15-a11y-rendimiento.md`. | alta | 30/11 |


