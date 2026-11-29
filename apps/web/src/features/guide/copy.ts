// Textos del guía (español de España, de tú). Plan C §3.1: los del guía viven aquí, no en packages/i18n.
import type { Me, TargetLang } from '@radioguia/contracts';

export const G = {
  // Carcasa
  signOut: 'Salir',
  backToDashboard: 'Volver al panel',
  // Panel
  dashboardTitle: 'Tus tours',
  newTour: 'Nuevo tour',
  emptyTitle: 'Crea tu primer tour en un minuto',
  emptyBody: 'Título, idiomas y los nombres propios que vas a decir. O empieza con el tour de ejemplo.',
  useDemo: 'Usar el tour de ejemplo: Catedral de Oviedo',
  cloning: 'Copiando el tour de ejemplo…',
  loadError: 'No hemos podido cargar tus tours.',
  retry: 'Reintentar',
  edit: 'Editar',
  broadcast: 'Preparar emisión',
  terms: (n: number) => `${n} ${n === 1 ? 'término' : 'términos'} en el glosario`,
  lastSession: (iso: string | null) =>
    iso
      ? `Última emisión: ${new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))}`
      : 'Aún sin emitir',
  draft: 'Borrador',
  usage: (used: number, quota: number) => `${fmtHours(used)} de ${fmtHours(quota)} h de traducción este mes`,
  plan: (p: Me['plan']) => ({ free: 'Gratis', guia: 'Guía', empresa: 'Empresa', evento: 'Evento', demo: 'Demo' })[p],
  // Asistente
  steps: ['Datos', 'Idiomas', 'Glosario'] as const,
  saved: 'Guardado',
  saving: 'Guardando…',
  saveError: 'No se ha podido guardar. Lo intentamos de nuevo al siguiente cambio.',
  next: 'Siguiente',
  back: 'Atrás',
  title: 'Título del tour',
  titleHint: 'Entre 3 y 80 caracteres. Lo verán los oyentes al escanear.',
  titleErr: 'El título necesita entre 3 y 80 caracteres',
  description: 'Descripción',
  descriptionHint: 'Opcional. La IA la usa como contexto para traducir mejor (hasta 500 caracteres).',
  city: 'Ciudad',
  source: 'Hablas en español',
  sourceHint: 'El español es el idioma de origen; quien lo entienda oirá tu voz original.',
  targets: 'Idiomas de traducción',
  targetsHint: (max: number) => `Elige al menos uno. Tu plan permite hasta ${max}.`,
  targetsMin: 'Elige al menos un idioma',
  quota: (max: number) => `Tu plan permite ${max} idiomas a la vez.`,
  seePlans: 'Ver planes',
  glossaryTitle: 'Glosario',
  glossaryHint:
    'Nombres propios y palabras que la IA debe escribir bien. Si dejas vacía una traducción, se mantiene tal cual.',
  done: 'Preparar emisión',
  // Glosario
  term: 'Término en español',
  kind: 'Tipo',
  kinds: { place: 'Lugar', person: 'Persona', art: 'Arte', other: 'Otro' } as const,
  add: 'Añadir término',
  paste: 'Pegar lista',
  pasteTitle: 'Pegar una lista de términos',
  pasteHint: 'Un término por línea. Los repetidos se ignoran.',
  pasteAdd: (n: number) => `Añadir ${n} ${n === 1 ? 'término' : 'términos'}`,
  loadOviedo: 'Cargar términos de Oviedo',
  remove: 'Borrar',
  removed: (t: string) => `«${t}» borrado`,
  undo: 'Deshacer',
  duplicate: 'Ya está en el glosario',
  keep: 'igual',
  limit: (max: number) => `Máximo ${max} términos por tour`,
  count: (n: number, max: number) => `${n} de ${max}`,
  emptyGlossary: 'Aún no hay términos. Añade los nombres que vas a decir o carga los de Oviedo.',
  cancel: 'Cancelar',
} as const;

function fmtHours(min: number): string {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(min / 60);
}

/** Idiomas de destino por plan (BRIEFING §2.2 G3). */
export function maxLangs(plan: Me['plan']): number {
  return { free: 0, guia: 3, empresa: 5, evento: 5, demo: 4 }[plan];
}

export const TARGETS: TargetLang[] = ['en', 'fr', 'de', 'it', 'pt'];

/** Normaliza un término para detectar duplicados: sin mayúsculas, tildes ni espacios sobrantes. */
export function normalizeTerm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Comprobación previa y consola (G4, G5). */
export const PF = {
  title: 'Preparar emisión',
  subtitle: 'Comprobamos el micro, la conexión y la traducción antes de empezar.',
  creating: 'Abriendo la sala…',
  createError: 'No hemos podido abrir la sesión.',
  checks: {
    mic_permission: 'Permiso del micrófono',
    mic_level: 'Nivel del micrófono',
    livekit: 'Conexión de audio',
    worker: 'Traducción lista',
    wake_lock: 'Pantalla encendida',
  },
  pending: 'Comprobando…',
  ok: 'Listo',
  saySomething: 'Di algo: «Bienvenidos a Oviedo»',
  micHeard: 'Te oímos bien',
  permissionDenied: 'El navegador no deja usar el micrófono',
  permissionHelp: {
    chrome: 'Chrome: toca el candado de la barra de direcciones → Permisos → Micrófono → Permitir.',
    safari: 'Safari (iPhone): toca «aA» en la barra → Ajustes del sitio web → Micrófono → Permitir.',
    firefox: 'Firefox: toca el icono del micrófono tachado en la barra de direcciones → Permitir.',
  },
  noSignal: 'No te oímos. Acerca el micro o comprueba que el de solapa está encendido.',
  livekitDown: 'No hay conexión con el servidor de audio. Revisa la red.',
  workerDown: 'La traducción no arranca. Inténtalo de nuevo en unos segundos.',
  wakeLockWarn: 'Este móvil no puede mantener la pantalla encendida solo: desactiva el bloqueo automático.',
  retry: 'Reintentar',
  goLive: 'Empezar a emitir',
  goingLive: 'Conectando el micro…',
  goLiveHint: 'Se activa cuando las cuatro primeras comprobaciones están en verde.',
  share: {
    title: 'Para tus oyentes',
    body: 'Que escaneen el QR o escriban el código. Pueden entrar ya: verán «El guía empezará en un momento».',
    fullscreen: 'Pantalla completa',
    copy: 'Copiar enlace',
    copied: 'Enlace copiado',
    share: 'Compartir',
    shareText: (title: string) => `Escucha «${title}» en tu idioma`,
    projector: 'Abrir proyector',
  },
} as const;

/** Consola en directo (G5). */
export const LC = {
  connecting: 'Conectando…',
  live: 'EN DIRECTO',
  paused: 'En pausa',
  reconnecting: 'Reconectando…',
  listeners: (n: number) => `${n} ${n === 1 ? 'oyente' : 'oyentes'}`,
  mute: 'Silenciar micrófono',
  unmute: 'Activar micrófono',
  micMuted: 'Micro silenciado: los oyentes no te oyen',
  lagHigh: 'Haz una pausa breve: la traducción va con retraso',
  workerDown: 'La traducción no está disponible; los oyentes oyen tu voz original',
  reconnectingBanner: 'Reconectando… tu voz no se está enviando',
  pausedBanner: 'Traducción en pausa: los oyentes oyen tu voz original',
  ending: 'Terminando: los oyentes acaban de oír la traducción…',
  understood: 'Lo que entendemos',
  understoodEmpty: 'Aquí verás lo que el sistema entiende de lo que dices.',
  flags: (n: number) => (n === 1 ? '1 frase no entendida' : `${n} frases no entendidas`),
  showQr: 'Mostrar QR',
  monitor: 'Escuchar un idioma',
  monitorOff: 'Dejar de escuchar',
  monitoring: (l: string) => `Escuchando ${l}`,
  pause: 'Pausar',
  resume: 'Reanudar',
  end: 'Terminar tour',
  endTitle: '¿Terminar el tour?',
  endBody: 'Los oyentes terminan de oír lo que queda de traducción y pasan a la pantalla de despedida.',
  endConfirm: 'Terminar tour',
  cancel: 'Seguir emitiendo',
  modes: {
    normal: '',
    catchup: 'acelerando',
    captions_only: 'solo subtítulos',
    degraded: 'voz original',
    off: 'apagado',
  } as const,
  translating: 'traducción sonando',
  silent: 'en silencio',
} as const;
