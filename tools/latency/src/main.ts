// tools/latency. De momento solo `--listen` (B05); el banco de retraso p50/p95 llega en B08.
// Uso: pnpm --filter @radioguia/latency listen -- --session <id> [--listen en] [--seconds 30] [--out tmp/received-en.wav]
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { dispose } from '@livekit/rtc-node';
import { TargetLangSchema } from '@radioguia/contracts';
import { listen } from './listen';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    listen: { type: 'string' },
    session: { type: 'string' },
    url: { type: 'string' },
    token: { type: 'string' },
    seconds: { type: 'string', default: '30' },
    out: { type: 'string' },
  },
});

const lang = TargetLangSchema.parse(values.listen ?? 'en');
const out = resolve(values.out ?? `tmp/received-${lang}.wav`);
try {
  await listen({
    lang,
    session: values.session,
    url: values.url,
    token: values.token,
    seconds: Number(values.seconds),
    out,
  });
} finally {
  await dispose();
}
