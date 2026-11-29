// `data-testid` que usan los e2e de A (plan A14). C los respeta en sus pantallas definitivas; mientras tanto los
// pinta el placeholder de la fase común (components/dev/realtime-debug.tsx). Cambiar uno = avisar a A.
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
