// Punto único de acceso a la API para la interfaz (dueño: A). Interfaz: ApiClient de @radioguia/contracts.
// Fase común: siempre devuelve MockApiClient. A06/A07 añade la versión HTTP y la elige si NEXT_PUBLIC_MOCK_API !== '1'.
import type { ApiClient } from '@radioguia/contracts';
import { MockApiClient } from './mock-api-client';

let client: ApiClient | null = null;

/** De momento siempre true; A07 lo cambia por `process.env.NEXT_PUBLIC_MOCK_API === '1'`. */
export const isMockApi = (): boolean => true;

export function getApiClient(): ApiClient {
  client ??= new MockApiClient();
  return client;
}

export { MockApiClient };
