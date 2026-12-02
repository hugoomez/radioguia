// El reloj de Soniox cuenta audio enviado, no tiempo: tras silenciar el micro hay que desplazar el origen. Si no, cada
// segmento posterior parecía llegar tarde lo que duró el silencio y el controlador resincronizaba (N4) sin parar.
import { createSegmenter, LagController, type Segment } from '@radioguia/pipeline';
import { describe, expect, it } from 'vitest';
import type { SttTokens, SttTranslateStream } from '../src/engines/types';
import { SttSupervisor } from '../src/session/rotation';

function setup() {
  const clock = { now: 1_000_000 };
  let emit: (t: SttTokens) => void = () => undefined;
  const segs: Segment[] = [];
  const stream: SttTranslateStream = {
    write: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    close: async () => undefined,
    on: ((ev: string, cb: (t: SttTokens) => void) => {
      if (ev === 'tokens') emit = cb;
    }) as SttTranslateStream['on'],
  };
  const sup = new SttSupervisor({
    key: 'en',
    open: async () => stream,
    onTokens: (t) => seg.push(t),
    onStreamStart: () => undefined,
    now: () => clock.now,
    uplinkMs: 0,
  });
  const seg = createSegmenter({
    lang: 'en',
    now: () => clock.now,
    uplinkMs: 0,
    streamStartWallMs: (t) => sup.startWallAt(t),
    onSegment: (s) => segs.push(s),
  });
  const speak = (ms: number) => {
    for (let i = 0; i < ms / 40; i++) {
      sup.write(new Int16Array(640), clock.now);
      clock.now += 40;
    }
  };
  const say = (text: string, startMs: number, endMs: number) =>
    emit({
      original: [{ text, startMs, endMs, isFinal: true }],
      translation: [{ text, isFinal: true }],
      endpoint: false,
    });
  return { clock, sup, segs, speak, say };
}

describe('reloj del flujo de STT', () => {
  it.each([5_000, 60_000])('un silencio de %d ms no infla el retraso ni provoca resincronización', async (gapMs) => {
    const { clock, sup, segs, speak, say } = setup();
    await sup.start();
    speak(2000);
    say('Hello.', 0, 2000);
    sup.pause();
    clock.now += gapMs;
    sup.resume();
    speak(2000);
    say('I go on.', 2000, 4000);
    const end = segs[1]?.srcEndWallMs ?? 0;
    expect(clock.now - end).toBeLessThan(500);
    expect(new LagController({ now: () => clock.now }).decide(end, 0).resync).toBe(false);
  });

  it('lo dicho antes del silencio conserva su hora aunque llegue después', async () => {
    const { clock, sup, segs, speak, say } = setup();
    await sup.start();
    speak(2000);
    clock.now += 10_000;
    speak(1000);
    say('Late.', 0, 2000);
    expect(segs[0]?.srcEndWallMs).toBe(1_002_000);
  });

  it('el jitter normal no mueve el origen', async () => {
    const { clock, sup, speak } = setup();
    await sup.start();
    speak(1000);
    clock.now += 200;
    speak(1000);
    expect(sup.startWallAt(1500)).toBe(1_000_000);
  });
});
