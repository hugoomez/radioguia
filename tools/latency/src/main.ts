// tools/latency (plan B §B05 y §B08).
//   Banco:   pnpm latency -- --local --wav fixtures/audio/monologo-es-3min.wav --langs en,fr,de --listeners 30
//            [--engine real|mock] [--seconds N] [--label texto] [--worker http://localhost:8787] [--out dir]
//   Escucha: pnpm --filter @radioguia/latency listen -- --session <id> --listen en [--seconds 30]
// Sale con código 1 si no se cumplen los objetivos de §8.5 (con --engine mock, solo si la tubería falla).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { dispose } from '@livekit/rtc-node';
import { TargetLangSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { listen } from './listen';
import { renderMarkdown } from './report';
import { ROOT, runBench } from './run';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    listen: { type: 'string' },
    session: { type: 'string' },
    url: { type: 'string' },
    token: { type: 'string' },
    out: { type: 'string' },
    seconds: { type: 'string' },
    local: { type: 'boolean', default: false },
    api: { type: 'string' },
    wav: { type: 'string', default: 'fixtures/audio/monologo-es-3min.wav' },
    langs: { type: 'string', default: 'en,fr,de' },
    listeners: { type: 'string', default: '30' },
    engine: { type: 'string', default: 'real' },
    label: { type: 'string' },
    worker: { type: 'string', default: process.env.WORKER_URL ?? 'http://localhost:8787' },
    'no-spawn-worker': { type: 'boolean', default: false },
  },
});

async function main(): Promise<number> {
  if (values.listen) {
    const lang = TargetLangSchema.parse(values.listen);
    await listen({
      lang,
      session: values.session,
      url: values.url,
      token: values.token,
      seconds: Number(values.seconds ?? 30),
      out: resolve(values.out ?? `tmp/received-${lang}.wav`),
    });
    return 0;
  }
  if (values.api) {
    console.error('[latency] --api (sesión por la API pública de A) aún no está: usa --local. Ver DECISIONS B08.');
    return 2;
  }
  const engine = z.enum(['real', 'mock']).parse(values.engine);
  const langs = z
    .array(TargetLangSchema)
    .min(1)
    .parse(values.langs.split(',').map((s) => s.trim()));
  const { report, files } = await runBench({
    wav: pickWav(values.wav),
    langs,
    listeners: Number(values.listeners),
    engine,
    seconds: values.seconds ? Number(values.seconds) : undefined,
    label: values.label ?? engine,
    workerUrl: values.worker.replace(/\/$/, ''),
    workerSecret: process.env.WORKER_SHARED_SECRET || 'dev-worker-secret-not-real',
    livekit: {
      url: process.env.LIVEKIT_URL ?? 'ws://localhost:7880',
      apiKey: process.env.LIVEKIT_API_KEY ?? 'devkey',
      apiSecret: process.env.LIVEKIT_API_SECRET ?? 'secret',
    },
    outDir: resolve(ROOT, values.out ?? 'docs/reports/latency'),
    noSpawnWorker: values['no-spawn-worker'],
  });
  console.log(renderMarkdown(report));
  console.log(`[latency] informe: ${files.md}`);
  if (engine === 'mock') {
    // Con motores mock se comprueba la tubería del banco, no la calidad.
    const broken = report.langs.some((l) => l.measured === 0) || report.original.delayMs === null;
    return broken ? 1 : 0;
  }
  return report.ok ? 0 : 1;
}

let code = 1;
try {
  code = await main();
} catch (err) {
  console.error(`[latency] ${(err as Error).message}`);
} finally {
  await dispose();
}
process.exit(code);

/** Sin la grabación humana, el monólogo sintético (B08.1); el informe lo marca como sintético. */
function pickWav(wav: string): string {
  const real = 'fixtures/audio/monologo-es-3min.wav';
  const synthetic = 'fixtures/audio/monologo-es-3min-sintetico.wav';
  if (wav === real && !existsSync(resolve(ROOT, real)) && existsSync(resolve(ROOT, synthetic))) {
    console.warn(`[latency] no está ${real}: uso ${synthetic} (SINTÉTICO)`);
    return synthetic;
  }
  return wav;
}
