// Logs estructurados con pino. Nunca se registran secretos ni el texto completo de los subtítulos.
import { type Logger, pino } from 'pino';
import type { Config } from './config';

export type { Logger };

export const REDACT_PATHS = [
  'req.headers.authorization',
  'headers.authorization',
  'authorization',
  '*.token',
  'livekit.token',
  'callback.token',
  'req.body.livekit.token',
  'req.body.callback.token',
];

export function createLogger(cfg: Pick<Config, 'logLevel' | 'version'>): Logger {
  return pino({
    level: cfg.logLevel,
    base: { svc: 'translator', version: cfg.version },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  });
}
