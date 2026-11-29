// tools/demo-replay (plan B §B13).
//   pnpm --filter @radioguia/demo-replay record -- --session <id> [--langs en,fr,de] [--seconds 90] [--out dir]
//        [--captions <ruta del demo-catedral.json>] [--name demo-catedral]
// Escribe en --out (por defecto tools/demo-replay/tmp/, ignorado por git) `timeline.json` y `{es,en,fr,de}.wav`.
// Para sustituir los recursos del plan B2: --out fixtures/demo-replay --captions fixtures/captions/demo-catedral.json
// (solo con una sesión REAL y revisión humana de las traducciones; luego A regenera su copia: ver DECISIONS B13).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dispose } from '@livekit/rtc-node';
import { TargetLangSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { alignAudio, buildTimeline, downsample, REPLAY_EXPORT_RATE, REPLAY_SAMPLE_RATE } from './export';
import { record } from './record';
import { encodeWav } from './wav';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const [command, ...rest] = process.argv.slice(2).filter((a) => a !== '--');
const { values } = parseArgs({
  args: rest,
  options: {
    session: { type: 'string' },
    langs: { type: 'string', default: 'en,fr,de' },
    seconds: { type: 'string', default: '90' },
    out: { type: 'string', default: 'tools/demo-replay/tmp' },
    captions: { type: 'string' },
    name: { type: 'string', default: 'demo-catedral' },
    rate: { type: 'string', default: String(REPLAY_EXPORT_RATE) },
  },
});

async function main(): Promise<number> {
  if (command !== 'record') {
    console.error(
      'Uso: demo-replay record -- --session <id> [--langs en,fr,de] [--seconds 90] [--out dir] [--captions ruta]',
    );
    return 2;
  }
  if (!values.session) throw new Error('Falta --session');
  const langs = z
    .array(TargetLangSchema)
    .min(1)
    .parse(values.langs.split(',').map((s) => s.trim()));
  const rec = await record({
    sessionId: values.session,
    langs,
    url: process.env.LIVEKIT_URL ?? 'ws://localhost:7880',
    apiKey: process.env.LIVEKIT_API_KEY ?? 'devkey',
    apiSecret: process.env.LIVEKIT_API_SECRET ?? 'secret',
    seconds: Number(values.seconds),
  });
  // export: valida con TimelineSchema y escribe la línea de tiempo y los WAV.
  const timeline = buildTimeline(rec, values.name);
  const out = resolve(ROOT, values.out);
  mkdirSync(out, { recursive: true });
  const json = `${JSON.stringify(timeline, null, 2)}\n`;
  writeFileSync(join(out, 'timeline.json'), json);
  for (const [lang, file] of Object.entries(timeline.audio)) {
    const chunks = rec.audio[lang as keyof typeof rec.audio] ?? [];
    writeFileSync(
      join(out, file),
      encodeWav(
        downsample(alignAudio(chunks, rec.startedAt, timeline.durationMs), REPLAY_SAMPLE_RATE, Number(values.rate)),
        Number(values.rate),
      ),
    );
  }
  if (values.captions) writeFileSync(resolve(ROOT, values.captions), json);
  const finals = timeline.entries.filter((e) => e.message.type === 'caption' && e.message.kind === 'final').length;
  console.log(
    `[demo-replay] ${out}: ${timeline.entries.length} eventos (${finals} finales), ${(timeline.durationMs / 1000).toFixed(1)} s, audio ${Object.keys(timeline.audio).join(', ') || '—'}`,
  );
  return finals > 0 ? 0 : 1;
}

let code = 1;
try {
  code = await main();
} catch (err) {
  console.error(`[demo-replay] ${(err as Error).message}`);
} finally {
  await dispose();
}
process.exit(code);
