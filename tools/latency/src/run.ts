// Una ejecución del banco de retraso (plan B §B08.2): sesión → guía falso con el WAV → colectores y oyentes →
// informe con veredicto. Modo local: sala con RoomServiceClient + `POST /v1/sessions/:id/start` del worker.
import { type ChildProcess, execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IDENTITY,
  roomName,
  type StartSessionRequest,
  StartSessionRequestSchema,
  type TargetLang,
} from '@radioguia/contracts';
import { SEGMENTER } from '@radioguia/pipeline';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { correlateDelay, envelopeDb } from './audio-onset';
import { LangCollector, type LiveKitTarget, LoadListeners, OriginalCollector, syncClock } from './collector';
import { type CostInput, computeCostReport } from './cost-report';
import { histogramQuantiles } from './metrics';
import { buildReport, type LatencyReport, type RunMeta, renderMarkdown, reportBaseName } from './report';
import { decodeWav } from './wav';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TSX = fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url));

export interface RunOptions {
  wav: string;
  langs: TargetLang[];
  listeners: number;
  engine: 'mock' | 'real';
  /** Segundos de audio a publicar (por defecto, el WAV entero). */
  seconds?: number | undefined;
  label: string;
  workerUrl: string;
  workerSecret: string;
  livekit: { url: string; apiKey: string; apiSecret: string };
  outDir: string;
  /** No arrancar el worker si no responde (por defecto se arranca uno local). */
  noSpawnWorker?: boolean;
  log?: (line: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function healthy(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

interface WorkerTuning {
  maxEndpointDelayMs: number;
  endpointLatencyLevel?: number;
  endpointSensitivity?: number;
  segmenter: { clauseMinChars: number; maxChars: number; silenceMs: number };
}

/** Ajuste efectivo del worker (B15), tal como lo publica en /healthz; null si no lo publica. */
async function workerTuning(url: string): Promise<WorkerTuning | null> {
  try {
    const r = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(2000) });
    const h = (await r.json()) as { tuning?: WorkerTuning };
    return h.tuning ?? null;
  } catch {
    return null;
  }
}

/** Arranca apps/translator (src/main.ts) en local. Con `--engine mock`, con los motores mock. */
function spawnWorker(o: RunOptions): ChildProcess {
  const port = new URL(o.workerUrl).port || '8787';
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: port,
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
    WORKER_SHARED_SECRET: o.workerSecret.length >= 16 ? o.workerSecret : '',
  };
  if (o.engine === 'mock') {
    env.STT_ENGINE = 'mock';
    env.TTS_PROVIDER = 'mock';
  }
  return spawn(process.execPath, [TSX, 'apps/translator/src/main.ts'], { cwd: ROOT, env, stdio: 'ignore' });
}

function gitSha(): string {
  try {
    return execSync('git rev-parse --short=10 HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    return 'sin-git';
  }
}

export async function runBench(o: RunOptions): Promise<{ report: LatencyReport; files: { md: string; json: string } }> {
  const log = o.log ?? ((l: string) => console.log(l));
  const startedAt = new Date();
  const wavPath = resolve(ROOT, o.wav);
  if (!existsSync(wavPath)) throw new Error(`No existe ${wavPath} (¿grabación pendiente? usa --wav o make:monologue)`);
  const wav = decodeWav(readFileSync(wavPath));
  const wavSeconds = wav.samples.length / wav.sampleRate;
  const seconds = Math.min(o.seconds ?? wavSeconds, wavSeconds);
  const synthetic = /sint[eé]tic|synthetic/i.test(wavPath);

  // 1. Worker.
  let worker: ChildProcess | null = null;
  if (!(await healthy(o.workerUrl))) {
    if (o.noSpawnWorker) throw new Error(`El worker no responde en ${o.workerUrl}`);
    log(`[latency] arranco un worker local en ${o.workerUrl} (motores ${o.engine})`);
    worker = spawnWorker(o);
    for (let i = 0; i < 60 && !(await healthy(o.workerUrl)); i++) await sleep(500);
    if (!(await healthy(o.workerUrl))) throw new Error('El worker local no arrancó');
  }

  const sessionId = randomBytes(8)
    .toString('hex')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12);
  const room = roomName(sessionId);
  const target: LiveKitTarget = { ...o.livekit, sessionId };
  const collectors = o.langs.map((l) => new LangCollector(target, l));
  const original = new OriginalCollector(target);
  const load = new LoadListeners(target, ['es', ...o.langs], o.listeners);
  let guide: ChildProcess | null = null;
  const auth = { authorization: `Bearer ${o.workerSecret}` };

  try {
    // 2. Sala y sesión (lazyTts=false, como en la demo).
    await new RoomServiceClient(o.livekit.url.replace(/^ws/, 'http'), o.livekit.apiKey, o.livekit.apiSecret).createRoom(
      {
        name: room,
        emptyTimeout: 300,
      },
    );
    const at = new AccessToken(o.livekit.apiKey, o.livekit.apiSecret, {
      identity: IDENTITY.translator,
      ttl: '2h',
      attributes: { role: 'translator' },
    });
    at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true });
    const req: StartSessionRequest = StartSessionRequestSchema.parse({
      sessionId,
      roomName: room,
      livekit: { serverUrl: o.livekit.url, token: await at.toJwt() },
      sourceLang: 'es',
      targetLangs: o.langs,
      glossary: [],
      tourContext: { title: 'Catedral de Oviedo', description: 'Banco de retraso', city: 'Oviedo' },
      voices: {},
      engine: o.engine === 'mock' ? 'mock' : 'soniox-cascade',
      ttsProvider: o.engine === 'mock' ? 'mock' : 'soniox',
      limits: { maxDurationMin: 30, lazyTts: false, captionsOnly: false },
      isDemo: true,
      callback: { baseUrl: 'http://127.0.0.1:9', token: 'latency' },
    });
    const sessionStartedAt = Date.now();
    const res = await fetch(`${o.workerUrl}/v1/sessions/${sessionId}/start`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (res.status !== 202) throw new Error(`start respondió ${res.status}: ${await res.text()}`);
    for (let i = 0; i < 40; i++) {
      const st = await fetch(`${o.workerUrl}/v1/sessions/${sessionId}/stats`, { headers: auth });
      if (st.ok && ((await st.json()) as { state: string }).state === 'live') break;
      await sleep(250);
    }

    // 3. Colectores, voz original y oyentes de carga.
    await Promise.all([...collectors.map((c) => c.join(`lat${c.language}`)), original.join('latorig')]);
    await load.start();
    const ping = collectors[0] ? await syncClock(collectors[0].room) : null;
    const clock =
      ping === null ? { offsetMs: 0, method: 'same-host' as const } : { offsetMs: ping, method: 'rg.ping' as const };
    log(
      `[latency] sesión ${sessionId}: ${o.langs.join(', ')} · ${load.connected}/${o.listeners} oyentes · reloj ${clock.method} (${clock.offsetMs} ms)`,
    );

    // 4. Guía falso en tiempo real; se anota cuándo empieza a publicar (para la voz original).
    let publishAt: number | null = null;
    guide = spawn(process.execPath, [TSX, 'tools/fake-guide/src/main.ts', '--session', sessionId, '--wav', wavPath], {
      cwd: ROOT,
      env: {
        ...process.env,
        LIVEKIT_URL: o.livekit.url,
        LIVEKIT_API_KEY: o.livekit.apiKey,
        LIVEKIT_API_SECRET: o.livekit.apiSecret,
        INIT_CWD: ROOT,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    guide.stdout?.on('data', (d: Buffer) => {
      if (publishAt === null && d.toString().includes('publicando')) publishAt = Date.now();
    });
    for (let i = 0; i < 100 && publishAt === null; i++) await sleep(100);
    log(`[latency] guía falso publicando ${relative(ROOT, wavPath)} (${seconds.toFixed(0)} s)…`);
    await sleep(seconds * 1000);
    guide.kill('SIGTERM');
    // Margen para que suene lo encolado.
    await sleep(8000);

    // 5. TTFB del worker, y fin.
    const metricsText = await fetch(`${o.workerUrl}/metrics`, { headers: auth })
      .then((r) => r.text())
      .catch(() => '');
    const sessionSeconds = (Date.now() - sessionStartedAt) / 1000;
    await fetch(`${o.workerUrl}/v1/sessions/${sessionId}/stop`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'admin' }),
    }).catch(() => undefined);

    const sentDb = envelopeDb(wav.samples.subarray(0, Math.round(seconds * wav.sampleRate)), wav.sampleRate);
    const originalDelay = publishAt === null ? null : correlateDelay(sentDb, original.envelope, publishAt);
    const tuning = await workerTuning(o.workerUrl);
    const meta: RunMeta = {
      startedAt: startedAt.toISOString(),
      sha: gitSha(),
      label: o.label,
      environment: `local (${new URL(o.workerUrl).host})`,
      audio: { file: relative(ROOT, wavPath).replace(/\\/g, '/'), synthetic, seconds: Math.round(seconds) },
      listeners: {
        requested: o.listeners,
        connected: load.connected,
        note: 'oyentes de carga del propio tools/latency (el loadtest de A, A15, aún no existe)',
      },
      engine: o.engine,
      clock,
      config: {
        max_endpoint_delay_ms: tuning?.maxEndpointDelayMs ?? '¿? (el worker no lo publica)',
        'fin de turno (nivel / sensibilidad)': `${tuning?.endpointLatencyLevel ?? '¿?'} / ${tuning?.endpointSensitivity ?? '¿?'}`,
        'segmentador (cláusula / máx. / silencio)': tuning
          ? `${tuning.segmenter.clauseMinChars} car. / ${tuning.segmenter.maxChars} car. / ${tuning.segmenter.silenceMs} ms`
          : `¿? (el worker no lo publica; por defecto ${SEGMENTER.clauseMinChars} / ${SEGMENTER.maxChars} / ${SEGMENTER.silenceMs})`,
        uplink_ms: Number(process.env.UPLINK_MS ?? 120),
        tts: o.engine === 'mock' ? 'mock' : `soniox ${process.env.SONIOX_TTS_MODEL ?? 'tts-rt-v2'}`,
        voz: process.env.DEFAULT_TTS_VOICE || 'Bryce',
        stt: o.engine === 'mock' ? 'mock' : `soniox ${process.env.SONIOX_STT_MODEL ?? 'stt-rt-v6'}`,
      },
    };
    const report = buildReport(
      meta,
      collectors.map((c) => {
        const ttfb = histogramQuantiles(metricsText, 'rg_tts_ttfb_ms', { lang: c.language });
        return {
          lang: c.language,
          captions: c.captions,
          envelope: c.envelope,
          lagHighAlerts: c.lagHighAlerts,
          ttfb: ttfb ? { p50: ttfb.p50, p95: ttfb.p95 } : undefined,
        };
      }),
      originalDelay,
    );
    // B09: coste de esta ejecución y extrapolación a un tour tipo.
    const costInput: CostInput = {
      sessionSeconds,
      spokenSeconds: seconds,
      langs: report.langs.map((l) => ({ lang: l.lang, ttsSeconds: l.ttsSeconds })),
      listeners: load.connected,
      ttsProvider: o.engine === 'mock' ? 'mock' : 'soniox',
      workerCostUsd: collectors[0]?.lastCostUsd ?? null,
    };
    report.costInput = costInput;
    report.cost = computeCostReport(costInput);
    mkdirSync(o.outDir, { recursive: true });
    const base = join(o.outDir, reportBaseName(startedAt, meta.sha, o.label));
    const md = `${base}.md`;
    const json = `${base}.json`;
    writeFileSync(md, renderMarkdown(report));
    writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
    return { report, files: { md, json } };
  } finally {
    guide?.kill('SIGTERM');
    await Promise.all([...collectors.map((c) => c.leave()), original.leave(), load.stop()]);
    if (worker) {
      worker.kill('SIGTERM');
      await sleep(500);
    }
  }
}
