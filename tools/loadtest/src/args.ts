import { fileURLToPath } from 'node:url';

// pnpm loadtest -- --api <url> --code <CODE> --listeners 40 --langs en:15,fr:10,de:10,es:5 --duration 180
//                   [--chaos 0.2] [--procs 4] [--worker <url>] [--worker-cpus 2] [--env local|cloud] [--out <dir>]
export interface LoadtestArgs {
  api: string;
  code: string;
  listeners: number;
  langs: { lang: string; count: number }[];
  durationSec: number;
  chaos: number;
  procs: number;
  worker: string | null;
  workerCpus: number;
  env: string;
  out: string;
  rampMs: number;
}

export function parseLangs(spec: string, total: number): { lang: string; count: number }[] {
  const parts = spec
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error('--langs vacío');
  const weighted = parts.map((p) => {
    const [lang, n] = p.split(':');
    if (!lang || !/^(es|en|fr|de|it|pt)$/.test(lang)) throw new Error(`Idioma no válido en --langs: ${p}`);
    return { lang, count: n === undefined ? NaN : Number(n) };
  });
  if (weighted.every((w) => Number.isFinite(w.count))) return weighted;
  // Sin cantidades: reparto equitativo de --listeners.
  const base = Math.floor(total / weighted.length);
  let rest = total - base * weighted.length;
  return weighted.map((w) => ({ lang: w.lang, count: base + (rest-- > 0 ? 1 : 0) }));
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): LoadtestArgs {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const listeners = Number(get('listeners') ?? 40);
  const langs = parseLangs(get('langs') ?? 'en,fr,de,es', listeners);
  const total = langs.reduce((a, l) => a + l.count, 0);
  const chaos = Number(get('chaos') ?? 0);
  if (!(chaos >= 0 && chaos <= 1)) throw new Error('--chaos debe estar entre 0 y 1');
  return {
    api: (get('api') ?? env.LOADTEST_API ?? 'http://localhost:3000').replace(/\/$/, ''),
    code: (get('code') ?? env.DEMO_JOIN_CODE ?? 'OVIEDO').toUpperCase(),
    listeners: total,
    langs,
    durationSec: Number(get('duration') ?? 180),
    chaos,
    procs: Math.max(1, Number(get('procs') ?? 1)),
    worker: (get('worker') ?? env.WORKER_URL ?? null)?.replace(/\/$/, '') ?? null,
    workerCpus: Number(get('worker-cpus') ?? 2),
    env: get('env') ?? (/localhost|127\.0\.0\.1/.test(get('api') ?? 'localhost') ? 'local' : 'cloud'),
    out: get('out') ?? fileURLToPath(new URL('../../../docs/reports/loadtest', import.meta.url)),
    rampMs: Number(get('ramp-ms') ?? 100),
  };
}
