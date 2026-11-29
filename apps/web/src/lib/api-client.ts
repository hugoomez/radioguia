// Punto único de acceso a la API para la interfaz (dueño: A). Interfaz: ApiClient de @radioguia/contracts.
// Por defecto la API real (HttpApiClient); con NEXT_PUBLIC_MOCK_API=1, la simulada en memoria (MockApiClient).
import type { ApiClient } from '@radioguia/contracts';
import { HttpApiClient } from './http-api-client';
import { MockApiClient } from './mock-api-client';

let client: ApiClient | null = null;

/** `NEXT_PUBLIC_MOCK_API=1` → API simulada (Next la sustituye en el build del navegador). */
export const isMockApi = (): boolean => process.env.NEXT_PUBLIC_MOCK_API === '1';

export function getApiClient(): ApiClient {
  client ??= isMockApi() ? new MockApiClient() : new HttpApiClient();
  return client;
}

/** Solo para tests. */
export function resetApiClientForTests(): void {
  client = null;
}

export { HttpApiClient, MockApiClient };
