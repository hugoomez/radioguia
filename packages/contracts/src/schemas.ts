// Registro de todos los esquemas Zod exportados, por nombre. Lo usan build-schemas, el snapshot y los tests de fixtures.
import { z } from 'zod';
import * as Api from './api';
import * as Constants from './constants';
import * as Realtime from './realtime';
import * as Rpc from './rpc';
import * as Status from './status';
import * as Timeline from './timeline';
import * as Worker from './worker';

const modules = { Api, Constants, Realtime, Rpc, Status, Timeline, Worker };

/** Nombre del export → esquema, en orden alfabético. */
export function allSchemas(): Record<string, z.ZodType> {
  const out: Record<string, z.ZodType> = {};
  for (const mod of Object.values(modules)) {
    for (const [name, value] of Object.entries(mod)) {
      if (value instanceof z.ZodType) out[name] = value;
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** JSON Schema (draft 2020-12) de un esquema, con el nombre como título. */
export function toJsonSchema(name: string, schema: z.ZodType): Record<string, unknown> {
  return { title: name, ...z.toJSONSchema(schema, { unrepresentable: 'any' }) };
}
