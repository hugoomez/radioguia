// Utilidades de los route handlers (plan A03): errores con ApiErrorSchema, validación de entrada y de salida.
import { ApiError, type ApiErrorBody, type ApiErrorCodeValue } from '@radioguia/contracts';
import type { z } from 'zod';
import { env } from './env';

export const STATUS_BY_CODE: Record<ApiErrorCodeValue, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  QUOTA_EXCEEDED: 402,
  SESSION_NOT_STARTABLE: 409,
  SESSION_NOT_LIVE: 409,
  SESSION_FULL: 409,
  RATE_LIMITED: 429,
  WORKER_UNAVAILABLE: 503,
  INTERNAL: 500,
};

/** Lanza un ApiError con el estado HTTP que corresponde a su código. */
export function apiError(code: ApiErrorCodeValue, message: string, details?: unknown): ApiError {
  return new ApiError(code, message, STATUS_BY_CODE[code], details);
}

export function errorResponse(err: ApiError, headers?: HeadersInit): Response {
  const body: ApiErrorBody = {
    error: { code: err.code, message: err.message, ...(err.details === undefined ? {} : { details: err.details }) },
  };
  return Response.json(body, { status: err.status, headers });
}

/** Convierte cualquier excepción en una respuesta de error del contrato. */
export function handleError(err: unknown): Response {
  if (err instanceof ApiError) return errorResponse(err);
  console.error('[api] error no controlado', err);
  return errorResponse(apiError('INTERNAL', 'Error interno'));
}

/**
 * Respuesta JSON validada con el esquema de salida. Si no cumple: en desarrollo y tests lanza (es un fallo
 * nuestro); en producción lo registra y responde igualmente con el resultado del parseo parcial.
 */
export function json<S extends z.ZodType>(data: z.input<S>, schema: S, init?: ResponseInit): Response {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    if (!env.isProd) throw new Error(`Respuesta que no cumple el contrato: ${parsed.error.message}`);
    console.error('[api] respuesta fuera de contrato', parsed.error.issues);
    return Response.json(data, init);
  }
  return Response.json(parsed.data, init);
}

/** Lee y valida el cuerpo JSON; 400 VALIDATION si no es JSON o no cumple el esquema. */
export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    const text = await request.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw apiError('VALIDATION', 'El cuerpo no es JSON válido');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw apiError('VALIDATION', 'Datos no válidos', parsed.error.issues);
  return parsed.data;
}

/** Envuelve un handler para que cualquier error salga con el formato del contrato. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      return handleError(err);
    }
  };
}
