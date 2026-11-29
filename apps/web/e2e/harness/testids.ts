// `data-testid` de las pantallas de C que usan los e2e de A (plan A14). El estado del tiempo real se lee de la sonda
// `window.__rgE2E` (hooks.ts, activa con `?rt=`), no del DOM. Cambiar uno = avisar a A.
export const TESTIDS = {
  listener: {
    status: 'listener-status', // texto = ListenerStatus
    currentCaption: 'current-caption',
    hookState: 'hook-state', // JSON del estado del hook (solo placeholder)
  },
  guide: {
    status: 'guide-status', // texto = GuideStatus
    sourceCaption: 'source-caption',
  },
  projector: {
    status: 'projector-status', // texto = ProjectorStatus
    lane: (lang: string) => `lane-${lang}`,
  },
} as const;
