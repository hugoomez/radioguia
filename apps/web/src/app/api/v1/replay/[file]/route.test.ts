import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ctx, req } from '@/server/testing/test-db';
import { GET } from './route';

let dir: string;

describe('GET /api/v1/replay/:file', () => {
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'rg-replay-'));
    await writeFile(path.join(dir, 'en.wav'), new Uint8Array([82, 73, 70, 70]));
    await writeFile(path.join(dir, 'timeline.json'), '{"v":1}');
    process.env.RG_REPLAY_DIR = dir;
  });
  afterAll(async () => {
    delete process.env.RG_REPLAY_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  it('sirve el WAV y la línea de tiempo con su tipo', async () => {
    const wav = await GET(req('/api/v1/replay/en.wav'), ctx({ file: 'en.wav' }));
    expect(wav.status).toBe(200);
    expect(wav.headers.get('content-type')).toBe('audio/wav');
    expect((await wav.arrayBuffer()).byteLength).toBe(4);
    const tl = await GET(req('/api/v1/replay/timeline.json'), ctx({ file: 'timeline.json' }));
    expect(tl.headers.get('content-type')).toBe('application/json');
  });

  it('no grabado → 404; nombres fuera de la lista → 404 (sin path traversal)', async () => {
    expect((await GET(req('/api/v1/replay/fr.wav'), ctx({ file: 'fr.wav' }))).status).toBe(404);
    for (const file of ['../../package.json', 'x.mp3', '../en.wav', 'timeline.js']) {
      const res = await GET(req(`/api/v1/replay/${encodeURIComponent(file)}`), ctx({ file }));
      expect(res.status).toBe(404);
    }
  });
});
