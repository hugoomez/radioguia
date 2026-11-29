// Prueba de carga (plan A15). Uso: ver src/args.ts. Reparte los bots en --procs procesos (child_process.fork),
// agrega los resultados y escribe el informe en docs/reports/loadtest/.
import { execSync, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dispose } from '@livekit/rtc-node';
import { type LoadtestArgs, parseArgs } from './args';
import { ListenerBot } from './bot';
import { createRemover, startChaos } from './chaos';
import { writeReport } from './report';
import { aggregate, type BotResult } from './stats';

export const packageName = '@radioguia/loadtest' as const;

interface ChildTask {
  args: LoadtestArgs;
  bots: { id: string; lang: string }[];
  sessionId: string | null;
  startAt: number;
}

type ChildMsg = { type: 'concurrent'; n: number } | { type: 'done'; results: BotResult[] };

/** Plan de bots: ids y su idioma, en orden intercalado para que la rampa mezcle idiomas. */
export function planBots(args: LoadtestArgs): { id: string; lang: string }[] {
  const queues = args.langs.map((l) =>
    Array.from({ length: l.count }, (_, i) => ({ id: `${l.lang}-${i + 1}`, lang: l.lang })),
  );
  const out: { id: string; lang: string }[] = [];
  while (queues.some((q) => q.length))
    for (const q of queues) {
      const b = q.shift();
      if (b) out.push(b);
    }
  return out;
}

async function runBots(task: ChildTask, onConcurrent: (n: number) => void): Promise<BotResult[]> {
  const { args } = task;
  const bots = task.bots.map((b) => new ListenerBot({ api: args.api, code: args.code, lang: b.lang, id: b.id }));
  const endAt = task.startAt + args.durationSec * 1000;
  await Promise.all(
    bots.map(async (bot, i) => {
      await new Promise((r) => setTimeout(r, Math.max(0, task.startAt - Date.now()) + i * args.rampMs));
      await bot.join();
    }),
  );
  const stopChaos = startChaos(bots, { fraction: args.chaos, untilMs: endAt, remove: createRemover(task.sessionId) });
  const tick = setInterval(() => onConcurrent(bots.filter((b) => b.connected).length), 1000);
  onConcurrent(bots.filter((b) => b.connected).length);
  await new Promise((r) => setTimeout(r, Math.max(0, endAt - Date.now())));
  stopChaos();
  clearInterval(tick);
  await Promise.all(bots.map((b) => b.stop()));
  return bots.map((b) => b.result);
}

async function workerCpuSeconds(worker: string | null): Promise<number | null> {
  if (!worker) return null;
  try {
    const res = await fetch(`${worker}/metrics`, {
      headers: { authorization: `Bearer ${process.env.WORKER_SHARED_SECRET ?? 'dev-worker-secret-not-real'}` },
    });
    if (!res.ok) return null;
    const m = (await res.text()).match(/^(?:rg_)?process_cpu_seconds_total\s+([0-9.eE+-]+)/m);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

async function workerVersion(worker: string | null): Promise<string> {
  if (!worker) return 'n/d';
  try {
    const r = (await (await fetch(`${worker}/healthz`)).json()) as { version?: string };
    return r.version ?? 'n/d';
  } catch {
    return 'n/d';
  }
}

async function sessionIdFor(args: LoadtestArgs): Promise<string | null> {
  try {
    const r = await fetch(`${args.api}/api/v1/join/${args.code}`);
    if (!r.ok) return null;
    return ((await r.json()) as { sessionId: string }).sessionId;
  } catch {
    return null;
  }
}

async function main() {
  // Modo hijo: recibe su parte de los bots por IPC.
  if (process.env.LOADTEST_CHILD === '1') {
    process.once('message', async (task: ChildTask) => {
      const results = await runBots(task, (n) => process.send?.({ type: 'concurrent', n } satisfies ChildMsg));
      process.send?.({ type: 'done', results } satisfies ChildMsg, () => {
        void dispose().finally(() => process.exit(0));
      });
    });
    return;
  }

  const args = parseArgs(process.argv.slice(2));
  const startedAt = new Date();
  const info = await fetch(`${args.api}/api/v1/join/${args.code}`).catch(() => null);
  if (!info?.ok) {
    console.error(`No hay sesión con el código ${args.code} en ${args.api} (¿pnpm demo:create?).`);
    process.exit(2);
  }
  const sessionId = await sessionIdFor(args);
  const plan = planBots(args);
  console.log(
    `Prueba de carga: ${plan.length} bots en ${args.procs} procesos durante ${args.durationSec} s (caos ${args.chaos}).`,
  );
  const cpu0 = await workerCpuSeconds(args.worker);
  const t0 = Date.now();
  const startAt = Date.now() + 2000;
  const concurrentByChild = new Map<number, number>();
  let maxConcurrent = 0;
  const self = fileURLToPath(import.meta.url);
  const chunks = Array.from({ length: args.procs }, (_, p) => plan.filter((_, i) => i % args.procs === p));
  const results = (
    await Promise.all(
      chunks.map(
        (bots, p) =>
          new Promise<BotResult[]>((resolve, reject) => {
            const child = fork(self, [], { env: { ...process.env, LOADTEST_CHILD: '1' }, execArgv: process.execArgv });
            child.on('message', (m: ChildMsg) => {
              if (m.type === 'concurrent') {
                concurrentByChild.set(p, m.n);
                const total = [...concurrentByChild.values()].reduce((a, b) => a + b, 0);
                if (total > maxConcurrent) maxConcurrent = total;
              } else resolve(m.results);
            });
            child.on('exit', (code) => code !== 0 && reject(new Error(`proceso ${p} terminó con ${code}`)));
            child.send({ args, bots, sessionId, startAt } satisfies ChildTask);
          }),
      ),
    )
  ).flat();
  const cpu1 = await workerCpuSeconds(args.worker);
  const wallSec = (Date.now() - t0) / 1000;
  const cpuPct = cpu0 !== null && cpu1 !== null ? ((cpu1 - cpu0) / wallSec / args.workerCpus) * 100 : null;
  const agg = aggregate(results, maxConcurrent, args.durationSec, cpuPct);
  let commit = 'n/d';
  try {
    commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {}
  const incidents = results.filter((r) => r.joinError).map((r) => `${r.id}: ${r.joinError}`);
  const out = await writeReport(args, agg, results, {
    startedAt,
    commit,
    workerVersion: await workerVersion(args.worker),
    incidents,
  });
  for (const c of out.criteria)
    console.log(`${c.ok === null ? '➖' : c.ok ? '✅' : '❌'} ${c.name}: ${c.value} (objetivo ${c.target})`);
  console.log(`Informe: ${out.md}`);
  process.exit(out.ok ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();
