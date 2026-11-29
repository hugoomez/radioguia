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
