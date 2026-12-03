import type { Participant } from '@livekit/rtc-node';
import { describe, expect, it } from 'vitest';
import { EnergyVad } from '../src/livekit/audio-in';
import { countListeners } from '../src/livekit/listeners';
import { FrameQueue, OUT_FRAME_SAMPLES } from '../src/livekit/publishers';

describe('FrameQueue', () => {
  it('trocea en tramas de 10 ms y guarda el resto', () => {
    const q = new FrameQueue();
    q.push(new Int16Array(1000));
    expect(q.queuedMs).toBeCloseTo((1000 / 48000) * 1000);
    expect(q.shift()?.length).toBe(OUT_FRAME_SAMPLES);
    expect(q.shift()?.length).toBe(OUT_FRAME_SAMPLES);
    expect(q.shift()).toBeUndefined();
    q.push(new Int16Array(440)); // 40 + 440 = 480
    expect(q.shift()?.length).toBe(OUT_FRAME_SAMPLES);
    q.push(new Int16Array(10));
    q.flush();
    expect(q.queuedMs).toBe(10);
    q.clear();
    expect(q.queuedMs).toBe(0);
  });
});

describe('EnergyVad', () => {
  const loud = new Int16Array(640).fill(3000); // ≈ −21 dBFS
  const quiet = new Int16Array(640).fill(10); // ≈ −70 dBFS
  it('habla tras 200 ms por encima de −45 dBFS y calla tras 600 ms por debajo', () => {
    const vad = new EnergyVad();
    expect(vad.push(loud, 40)).toBe(false);
    for (let i = 0; i < 4; i++) vad.push(loud, 40);
    expect(vad.speaking).toBe(true);
    for (let i = 0; i < 14; i++) vad.push(quiet, 40);
    expect(vad.speaking).toBe(true);
    vad.push(quiet, 40);
    expect(vad.speaking).toBe(false);
  });
});

describe('countListeners', () => {
  const p = (identity: string, attributes: Record<string, string>) =>
    ({ identity, attributes }) as unknown as Participant;
  it('cuenta por atributo lang solo a los oyentes (por identidad: los atributos los puede cambiar cualquiera)', () => {
    const counts = countListeners([
      p('listener_a', { role: 'listener', lang: 'fr' }),
      p('listener_b', { role: 'listener', lang: 'fr' }),
      p('listener_c', { role: 'listener' }),
      p('x', { role: 'listener', lang: 'en' }),
      p('guide_1', { role: 'guide', lang: 'en' }),
      p('projector_1', { role: 'projector' }),
      p('listener_d', { lang: 'zz' }),
    ]);
    expect(counts).toEqual({ fr: 2, es: 2 });
  });
});

describe('pista de voz con restos de menos de 10 ms (B26)', () => {
  it('no congela el bucle de eventos', async () => {
    const { LangPublisher } = await import('../src/livekit/publishers');
    const pub = new LangPublisher('en');
    pub.enqueue(new Int16Array(4800).fill(500));
    pub.enqueue(new Int16Array(100).fill(500));
    const t0 = Date.now();
    const fired = await new Promise<number>((r) => setTimeout(() => r(Date.now() - t0), 300));
    expect(fired).toBeLessThan(1000);
    pub.endSegment();
    await pub.drained();
    await pub.close(null);
  });
});

describe('quién es el guía (B26)', () => {
  it('por la identidad firmada, no por atributos que un oyente puede cambiarse', async () => {
    const { isGuide, isListener } = await import('../src/livekit/room');
    const p = (identity: string, role?: string) => ({ identity, attributes: role ? { role } : {} }) as never;
    expect(isGuide(p('guide_u1demo000000'))).toBe(true);
    expect(isGuide(p('listener_abc', 'guide'))).toBe(false);
    expect(isListener(p('listener_abc'))).toBe(true);
    expect(isListener(p('guide_x', 'listener'))).toBe(false);
  });
});
