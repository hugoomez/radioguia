// Datos del modo simulado (MockApiClient). Mismo contenido que el seed de BRIEFING §7 y fixtures/glossary/oviedo.json
// (un test comprueba que el glosario coincide con el fixture).
import type { GlossaryTermInput, Me, SessionSummary, TargetLang } from '@radioguia/contracts';

export const MOCK_NOW = '2026-12-04T10:00:00.000Z';
export const MOCK_APP_URL = 'http://localhost:3000';
export const MOCK_SESSION_ID = 'oviedo000001';
export const MOCK_JOIN_CODE = 'OVIEDO';
export const MOCK_PROJECTOR_KEY = 'mock-projector-key';
export const MOCK_DEMO_TOUR_ID = 'tourdemo0001';

export const MOCK_ME: Me = {
  userId: 'u1demo000000',
  email: 'demo@radioguia.test',
  displayName: 'Lucía',
  city: 'Oviedo',
  tipUrl: 'https://example.com/propina/lucia',
  reviewUrl: 'https://example.com/resena/lucia',
  plan: 'demo',
  usage: { month: '2026-12', translationMinutes: 192, quotaMinutes: 300 },
};

export const DEMO_TOUR = {
  title: 'Visita a la Catedral de Oviedo',
  description:
    'Recorrido por la Catedral de San Salvador, la Cámara Santa y el prerrománico asturiano, al final del Camino Primitivo.',
  city: 'Oviedo',
  targetLangs: ['en', 'fr', 'de'] as TargetLang[],
};

type Row = [term: string, kind: GlossaryTermInput['kind'], en: string, fr: string, de: string];
const ROWS: Row[] = [
  [
    'Catedral de San Salvador',
    'place',
    'Cathedral of San Salvador',
    'cathédrale San Salvador',
    'Kathedrale San Salvador',
  ],
  ['Cámara Santa', 'place', 'Holy Chamber', 'Chambre sainte', 'Heilige Kammer'],
  ['Cruz de los Ángeles', 'art', 'Cross of the Angels', 'Croix des Anges', 'Engelskreuz'],
  ['Cruz de la Victoria', 'art', 'Victory Cross', 'Croix de la Victoire', 'Siegeskreuz'],
  ['Santo Sudario', 'art', 'Holy Shroud of Oviedo', "Suaire d'Oviedo", 'Schweißtuch von Oviedo'],
  ['Arca Santa', 'art', 'Holy Ark', 'Arche sainte', ''],
  ['Alfonso II el Casto', 'person', 'Alfonso II the Chaste', 'Alphonse II le Chaste', 'Alfons II. der Keusche'],
  ['Ramiro I', 'person', '', '', ''],
  ['Pelayo', 'person', '', 'Pélage', ''],
  ['prerrománico asturiano', 'art', 'Asturian pre-Romanesque', 'préroman asturien', 'asturische Vorromanik'],
  ['Santa María del Naranco', 'place', '', '', ''],
  ['San Miguel de Lillo', 'place', '', '', ''],
  ['Santullano', 'place', '', '', ''],
  ['San Julián de los Prados', 'place', '', '', ''],
  ['monte Naranco', 'place', 'Mount Naranco', 'mont Naranco', 'Monte Naranco'],
  ['Camino Primitivo', 'place', '', '', ''],
  ['Camino de Santiago', 'place', 'Way of St James', 'chemin de Saint-Jacques', 'Jakobsweg'],
  ['Covadonga', 'place', '', '', ''],
  ['Cimadevilla', 'place', '', '', ''],
  ['El Fontán', 'place', '', '', ''],
  ['calle Uría', 'place', '', '', ''],
  ['Teatro Campoamor', 'place', 'Campoamor Theatre', 'théâtre Campoamor', 'Campoamor-Theater'],
  ['Vetusta', 'other', '', '', ''],
];

export const OVIEDO_GLOSSARY: GlossaryTermInput[] = ROWS.map(([term, kind, en, fr, de]) => ({
  term,
  kind,
  translations: { ...(en && { en }), ...(fr && { fr }), ...(de && { de }) },
}));

export function mockSummary(sessionId: string, tourTitle: string): SessionSummary {
  const lang = (peak: number, p50: number, p95: number) => ({
    listenersPeak: peak,
    lagP50Ms: p50,
    lagP95Ms: p95,
    lagMaxMs: p95 + 600,
    segments: 10,
    droppedSegments: 0,
    ttsSeconds: 46.5,
    flags: 0,
  });
  return {
    sessionId,
    tourTitle,
    state: 'ended',
    startedAt: '2026-12-04T10:00:00.000Z',
    endedAt: '2026-12-04T10:01:20.000Z',
    durationSec: 80,
    speakingSec: 45,
    sourceListenersPeak: 2,
    langs: { en: lang(4, 1800, 2400), fr: lang(3, 1900, 2500), de: lang(2, 2100, 2700) },
    costUsd: 0.041,
    feedback: {
      count: 3,
      avg: 4.7,
      comments: [
        { lang: 'en', rating: 5, comment: 'Loved the Holy Chamber part!' },
        { lang: 'fr', rating: 5, comment: 'Très clair, merci.' },
        { lang: 'de', rating: 4, comment: 'Sehr interessant.' },
      ],
    },
  };
}
