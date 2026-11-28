/** Servicio que imita al worker traductor en LiveKit (00-COMMON K08). Dueño: B. */
export const packageName = '@radioguia/mock-translator' as const;
export { buildServer, type ServerOptions, type TranslatorSession } from './server';
