// Matriz de revisión visual (plan C §3.0): rutas × estados `?mock=`. La recorre visual.spec.ts.
// `core: true` = estado que también se captura en CI; el resto solo con SHOTS_FULL=1 (`pnpm shots`).

export interface ShotRoute {
  name: string;
  path: string;
  /** Estados ?mock= a capturar (vacío = la ruta tal cual). */
  states: { mock?: string; core?: boolean; extra?: string }[];
  /** Tamaños que tienen sentido (por defecto, todos). */
  viewports?: ViewportName[];
}

export type ViewportName = 'iphone15' | 'pixel7' | 'desktop' | 'projector';
export const VIEWPORTS: Record<ViewportName, { width: number; height: number }> = {
  iphone15: { width: 390, height: 844 },
  pixel7: { width: 412, height: 915 },
  desktop: { width: 1440, height: 900 },
  projector: { width: 1920, height: 1080 },
};
export const THEMES = ['dark', 'light'] as const;

const MOBILE: ViewportName[] = ['iphone15', 'pixel7', 'desktop'];
const BIG: ViewportName[] = ['desktop', 'projector'];

export const ROUTES: ShotRoute[] = [
  { name: 'design', path: '/design', states: [{ core: true }], viewports: ['iphone15', 'desktop'] },
  { name: 'landing', path: '/', states: [{ core: true }] },
  { name: 'privacidad', path: '/privacidad', states: [{ core: true }], viewports: MOBILE },
  { name: 'entrar', path: '/entrar', states: [{ core: true }], viewports: MOBILE },
  { name: 'registro', path: '/registro', states: [{ core: true }], viewports: MOBILE },
  {
    name: 'oyente-entrada',
    path: '/l/OVIEDO',
    viewports: MOBILE,
    states: [
      { mock: 'demo', core: true },
      { mock: 'loading' },
      { mock: 'not_found', core: true },
      { mock: 'scheduled' },
      { mock: 'full' },
      { mock: 'unsupported' },
      { mock: 'offline' },
    ],
  },
  {
    name: 'oyente-reproductor',
    path: '/l/OVIEDO/escuchar',
    viewports: MOBILE,
    states: [
      { mock: 'live', core: true },
      { mock: 'connecting' },
      { mock: 'waiting_guide' },
      { mock: 'audio_blocked' },
      { mock: 'reconnecting', core: true },
      { mock: 'degraded' },
      { mock: 'captions_only' },
      { mock: 'paused' },
      { mock: 'backgrounded' },
      { mock: 'offline' },
      { mock: 'ended', core: true },
    ],
  },
  { name: 'guia-panel', path: '/app', states: [{ core: true }], viewports: MOBILE },
  { name: 'guia-nuevo', path: '/app/tours/nuevo', states: [{ core: true }], viewports: MOBILE },
  {
    name: 'guia-emitir',
    path: '/app/tours/tourdemo0001/emitir',
    viewports: MOBILE,
    states: [{ mock: 'preflight', core: true }, { mock: 'ready' }, { mock: 'error' }],
  },
  {
    name: 'guia-consola',
    path: '/app/directo/oviedo000001',
    viewports: MOBILE,
    states: [
      { mock: 'live', core: true },
      { mock: 'connecting' },
      { mock: 'mic_muted' },
      { mock: 'paused' },
      { mock: 'reconnecting' },
      { mock: 'worker_down', core: true },
      { mock: 'ending' },
    ],
  },
  {
    name: 'guia-resumen',
    path: '/app/sesiones/oviedo000001',
    viewports: MOBILE,
    states: [{ mock: 'summary', core: true }],
  },
  {
    name: 'proyector',
    path: '/p/oviedo000001',
    viewports: BIG,
    states: [
      { mock: 'waiting', core: true },
      { mock: 'live', core: true },
      { mock: 'summary', core: true },
      { mock: 'replay' },
      { mock: 'connecting' },
      { mock: 'error' },
    ],
  },
  { name: '404', path: '/no-existe', states: [{ core: true }], viewports: ['iphone15', 'desktop'] },
];

/** URL final de una captura: estado + tema + audio silenciado + clave de /design. */
export function shotUrl(route: ShotRoute, state: ShotRoute['states'][number], theme: string, designKey: string) {
  const q = new URLSearchParams({ theme, mute: '1' });
  if (state.mock) q.set('mock', state.mock);
  if (route.name === 'design') q.set('k', designKey);
  if (state.extra) for (const [k, v] of new URLSearchParams(state.extra)) q.set(k, v);
  return `${route.path}?${q}`;
}
