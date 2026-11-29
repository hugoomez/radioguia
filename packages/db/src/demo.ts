// Constantes del usuario y el tour de demostración (sin E/S: las puede importar la web).
// Mismos identificadores que el modo simulado (apps/web/src/lib/mock-data.ts).
export const DEMO_USER = {
  id: 'u1demo000000',
  email: 'demo@radioguia.test',
  name: 'Lucía',
  city: 'Oviedo',
} as const;

export const DEMO_TOUR_ID = 'tourdemo0001';
export const DEMO_TOUR = {
  title: 'Visita a la Catedral de Oviedo',
  description:
    'Recorrido por la Catedral de San Salvador, la Cámara Santa y el prerrománico asturiano, al final del Camino Primitivo.',
  city: 'Oviedo',
  targetLangs: ['en', 'fr', 'de'] as ('en' | 'fr' | 'de')[],
};
