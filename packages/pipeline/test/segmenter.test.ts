import type { SourceToken, TranslationToken } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import {
  alnumCount,
  createSegmenter,
  type PartialCaption,
  SEGMENTER,
  type Segment,
  type SegmenterOptions,
} from '../src/segmenter';

const tr = (text: string, isFinal = true): TranslationToken => ({ text, isFinal });
const src = (text: string, startMs: number, endMs: number, isFinal = true): SourceToken => ({
  text,
  startMs,
  endMs,
  isFinal,
});

function setup(over: Partial<SegmenterOptions<'en' | 'es'>> = {}) {
  let now = 10_000;
  const segments: Segment[] = [];
  const partials: PartialCaption[] = [];
  const seg = createSegmenter<'en' | 'es'>({
    lang: 'en',
    now: () => now,
    uplinkMs: 120,
    streamStartWallMs: 1_000_000,
    onPartial: (p) => partials.push(p),
    onSegment: (s) => segments.push(s),
    ...over,
  });
  return {
    seg,
    segments,
    partials,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

/** Texto de exactamente `n` caracteres terminado en `end`. */
const textOf = (n: number, end: string) => `${'a'.repeat(n - end.length)}${end}`;

describe('segmentador · reglas de corte (BRIEFING §8.4, casos de §12.2)', () => {
  it.each([
    ['punto', 'Welcome to Oviedo.'],
    ['exclamación', 'Welcome!'],
    ['interrogación', 'Is this the cathedral?'],
    ['puntos suspensivos', 'And then…'],
    ['punto con comillas de cierre', 'He said "welcome."'],
    ['¿…? cerrado', '¿Sabéis qué es esto?'],
    ['¡…! cerrado', '¡Mirad la torre!'],
  ])('1 · sentence: %s', (_name, text) => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr(text)] });
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ text, flushReason: 'sentence', seq: 0 });
  });

  it('1 · "¿" abierto sin cerrar no corta', () => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr('¿Sabéis')] });
    expect(segments).toHaveLength(0);
  });

  it('2 · endpoint: token <end> final en el original o en la traducción, o `endpoint: true`', () => {
    for (const push of [
      { original: [src('<end>', 900, 900)], translation: [tr('Welcome to Oviedo')] },
      { original: [], translation: [tr('Welcome to Oviedo'), tr('<end>')] },
      { original: [], translation: [tr('Welcome to Oviedo')], endpoint: true },
    ]) {
      const { seg, segments } = setup();
      seg.push(push);
      expect(segments.map((s) => [s.text, s.flushReason])).toEqual([['Welcome to Oviedo', 'endpoint']]);
    }
  });

  it('2 · un <end> no final no corta, y un endpoint sin texto no crea segmento', () => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr('Welcome'), tr('<end>', false)] });
    expect(segments).toHaveLength(0);
    const b = setup();
    b.seg.push({ original: [], translation: [], endpoint: true });
    expect(b.segments).toHaveLength(0);
  });

  it.each([
    [39, ',', 0],
    [40, ',', 1],
    [40, ';', 1],
    [40, ':', 1],
    [39, ':', 0],
  ])('3 · clause: %i caracteres terminados en "%s" → %i segmentos', (n, end, expected) => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr(textOf(n, end))] });
    expect(segments).toHaveLength(expected);
    if (expected) expect(segments[0]?.flushReason).toBe('clause');
  });

  it('4 · length: 120 caracteres no cortan; 121 cortan en el último espacio y el resto sigue abierto', () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => `w${String(i).padStart(2, '0')}`).join(' ');
    const at120 = `${words(29)} xxxx`.slice(0, 120); // 120 caracteres
    expect(at120).toHaveLength(120);
    const a = setup();
    a.seg.push({ original: [], translation: [tr(at120)] });
    expect(a.segments).toHaveLength(0);

    const b = setup();
    const long = `${at120}z`; // 121 caracteres
    b.seg.push({ original: [], translation: [tr(long)] });
    expect(b.segments).toHaveLength(1);
    const cut = b.segments[0];
    expect(cut?.flushReason).toBe('length');
    expect(cut?.text.length).toBeLessThanOrEqual(120);
    expect(long.startsWith(cut?.text ?? '-')).toBe(true);
    // El resto se corta después con otra regla.
    b.seg.flush();
    expect(`${b.segments[0]?.text} ${b.segments[1]?.text}`).toBe(long);
  });

  it('4 · length sin espacios corta a los 120 y repite si hace falta', () => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr('x'.repeat(250))] });
    expect(segments.map((s) => s.text.length)).toEqual([120, 120]);
    expect(segments.every((s) => s.flushReason === 'length')).toBe(true);
  });

  it('5 · silence: 699 ms no corta, 700 ms sí', () => {
    const { seg, segments, advance } = setup();
    seg.push({ original: [], translation: [tr('Welcome to the cathedral')] });
    advance(699);
    seg.tick();
    expect(segments).toHaveLength(0);
    advance(1);
    seg.tick();
    expect(segments.map((s) => s.flushReason)).toEqual(['silence']);
    // Sin texto pendiente, el temporizador no hace nada.
    advance(5000);
    seg.tick();
    expect(segments).toHaveLength(1);
  });

  it('5 · silence se reinicia con cada token final nuevo (no con los no finales)', () => {
    const { seg, segments, advance } = setup();
    seg.push({ original: [], translation: [tr('Welcome')] });
    advance(600);
    seg.push({ original: [], translation: [tr(' to')] });
    advance(600);
    seg.tick();
    expect(segments).toHaveLength(0);
    seg.push({ original: [], translation: [tr(' the', false)] });
    advance(100);
    seg.tick();
    expect(segments.map((s) => s.text)).toEqual(['Welcome to']);
  });

  it('6 · flush: corta lo pendiente con su motivo; vacío no hace nada', () => {
    const { seg, segments } = setup();
    seg.flush();
    expect(segments).toHaveLength(0);
    seg.push({ original: [], translation: [tr('Welcome to')] });
    seg.flush();
    seg.push({ original: [], translation: [tr('the old town')] });
    seg.flush('endpoint');
    expect(segments.map((s) => [s.text, s.flushReason, s.seq])).toEqual([
      ['Welcome to', 'flush', 0],
      ['the old town', 'endpoint', 1],
    ]);
  });
});

describe('segmentador · parciales, ruido y tiempos', () => {
  it('los tokens no finales no generan segmentos (aunque acaben en punto) y salen en el parcial', () => {
    const { seg, segments, partials } = setup();
    seg.push({ original: [], translation: [tr('Welcome to Oviedo.', false)] });
    seg.push({ original: [], translation: [], endpoint: false });
    expect(segments).toHaveLength(0);
    expect(partials[0]).toMatchObject({ seq: 0, text: 'Welcome to Oviedo.' });
  });

  it('el parcial se reemplaza en cada respuesta: confirmado + provisional', () => {
    const { seg, partials, advance } = setup();
    seg.push({ original: [], translation: [tr('Welcome'), tr(' to th', false)] });
    advance(200);
    seg.push({ original: [], translation: [tr(' to the', false)] });
    expect(partials.map((p) => p.text)).toEqual(['Welcome to th', 'Welcome to the']);
  });

  it('parciales: como máximo uno cada 120 ms; el pendiente sale en tick()', () => {
    const { seg, partials, advance } = setup();
    seg.push({ original: [], translation: [tr('Wel', false)] });
    advance(50);
    seg.push({ original: [], translation: [tr('Welcome', false)] });
    expect(partials).toHaveLength(1);
    seg.tick();
    expect(partials).toHaveLength(1);
    advance(70);
    seg.tick();
    expect(partials.map((p) => p.text)).toEqual(['Wel', 'Welcome']);
    // Sin cambios no se repite.
    advance(500);
    seg.push({ original: [], translation: [tr('Welcome', false)] });
    expect(partials).toHaveLength(2);
  });

  it('tras un corte, el parcial usa seq + 1', () => {
    const { seg, partials, segments, advance } = setup();
    seg.push({ original: [], translation: [tr('Welcome.'), tr(' We are', false)] });
    expect(segments[0]?.seq).toBe(0);
    expect(partials.at(-1)).toMatchObject({ seq: 1, text: 'We are' });
    advance(1000);
    seg.push({ original: [], translation: [tr(' We are in Oviedo'), tr('<end>')] });
    expect(segments[1]).toMatchObject({ seq: 1, text: 'We are in Oviedo' });
    expect(seg.seq).toBe(2);
  });

  it.each([
    ['vacío', '   '],
    ['un carácter', 'a.'],
    ['solo puntuación', '¿?'],
    ['un dígito', '9!'],
  ])('ruido (%s) se descarta sin consumir seq', (_n, text) => {
    const { seg, segments } = setup();
    seg.push({ original: [], translation: [tr(text)] });
    seg.flush();
    expect(segments).toHaveLength(0);
    seg.push({ original: [], translation: [tr('Ok.')] });
    expect(segments).toEqual([expect.objectContaining({ text: 'Ok.', seq: 0 })]);
  });

  it('corta token a token: "Hola." en mitad de una respuesta', () => {
    const { seg, segments, partials } = setup();
    seg.push({ original: [], translation: [tr('Welcome.'), tr(' We'), tr(' are')] });
    expect(segments.map((s) => s.text)).toEqual(['Welcome.']);
    expect(partials.at(-1)?.text).toBe('We are');
  });

  it('srcSpan sale de los originales finales (la traducción no trae tiempos) y pasa a reloj de pared', () => {
    const { seg, segments } = setup();
    seg.push({
      original: [src('Bienvenidos', 1500, 2100), src(' a', 2100, 2200), src(' Oviedo', 2200, 2900, false)],
      translation: [tr('Welcome')],
    });
    seg.push({ original: [src(' Oviedo', 2200, 3000)], translation: [tr(' to Oviedo.')] });
    // wall(t) = streamStart + t − uplink
    expect(segments[0]).toMatchObject({
      text: 'Welcome to Oviedo.',
      srcStartWallMs: 1_000_000 + 1500 - 120,
      srcEndWallMs: 1_000_000 + 3000 - 120,
      createdAtMs: 10_000,
    });
  });

  it('el tramo se reinicia en cada corte; sin originales propios usa el último final conocido', () => {
    const { seg, segments } = setup();
    seg.push({ original: [src('Uno', 0, 500), src(' dos', 500, 900)], translation: [tr('One.'), tr(' Two.')] });
    expect(segments[0]).toMatchObject({ srcStartWallMs: 1_000_000 - 120, srcEndWallMs: 1_000_000 + 900 - 120 });
    expect(segments[1]).toMatchObject({ srcStartWallMs: 1_000_000 + 900 - 120, srcEndWallMs: 1_000_000 + 900 - 120 });
    seg.push({ original: [src(' tres', 1000, 1400)], translation: [tr(' Three.')] });
    expect(segments[2]).toMatchObject({ srcStartWallMs: 1_000_000 + 1000 - 120, srcEndWallMs: 1_000_000 + 1400 - 120 });
  });

  it('streamStartWallMs puede ser una función; si aún no se conoce, los tiempos son createdAt', () => {
    let start: number | null = null;
    const { seg, segments, partials } = setup({ streamStartWallMs: () => start });
    seg.push({ original: [src('Hola', 0, 400)], translation: [tr('Hello', false)] });
    expect(partials[0]).toMatchObject({ srcStartWallMs: null, srcEndWallMs: null });
    seg.push({ original: [], translation: [tr('Hello.')] });
    expect(segments[0]).toMatchObject({ srcStartWallMs: 10_000, srcEndWallMs: 10_000 });
    start = 5000;
    seg.push({ original: [src('Adiós', 1000, 1400)], translation: [tr('Bye.')] });
    expect(segments[1]).toMatchObject({ srcStartWallMs: 5000 + 1000 - 120, srcEndWallMs: 5000 + 1400 - 120 });
  });

  it('flujo `es`: el texto sale del original, con las mismas reglas', () => {
    const { seg, segments, partials } = setup({ lang: 'es', textFrom: 'original' });
    seg.push({
      original: [src('Bienvenidos', 0, 600), src(' a', 600, 700), src(' la', 700, 800, false)],
      translation: [tr('ignored.')],
    });
    expect(segments).toHaveLength(0);
    expect(partials[0]).toMatchObject({ lang: 'es', text: 'Bienvenidos a la' });
    seg.push({ original: [src(' la', 700, 800), src(' catedral.', 800, 1500)], translation: [] });
    expect(segments[0]).toMatchObject({
      lang: 'es',
      text: 'Bienvenidos a la catedral.',
      flushReason: 'sentence',
      srcStartWallMs: 1_000_000 - 120,
      srcEndWallMs: 1_000_000 + 1500 - 120,
    });
  });

  it('sin onPartial no falla', () => {
    const segments: Segment[] = [];
    const seg = createSegmenter({
      lang: 'fr',
      now: () => 0,
      uplinkMs: 0,
      streamStartWallMs: 0,
      onSegment: (s) => segments.push(s),
    });
    seg.push({ original: [], translation: [tr('Bonjour', false)] });
    seg.tick();
    seg.push({ original: [], translation: [tr('Bonjour.')] });
    expect(segments[0]?.text).toBe('Bonjour.');
  });

  it('firstSeq: los seq empiezan donde se diga', () => {
    const { seg, segments, partials } = setup({ firstSeq: 1_000 });
    seg.push({ original: [], translation: [tr('One.'), tr(' Two', false)] });
    expect(segments[0]?.seq).toBe(1_000);
    expect(partials.at(-1)?.seq).toBe(1_001);
    expect(seg.seq).toBe(1_001);
  });

  it('constantes y utilidades', () => {
    expect(SEGMENTER).toMatchObject({ clauseMinChars: 40, maxChars: 120, silenceMs: 700, partialThrottleMs: 120 });
    expect(alnumCount('¿Él, 9?')).toBe(3);
    expect(alnumCount('')).toBe(0);
  });
});

describe('puntos que no terminan frase', () => {
  const run = (lang: 'en' | 'fr' | 'de' | 'it' | 'pt' | 'es', text: string) => {
    const out: string[] = [];
    const seg = createSegmenter({
      lang,
      now: () => 0,
      uplinkMs: 0,
      streamStartWallMs: 0,
      onSegment: (x) => out.push(x.text),
    });
    for (const w of text.split(' ')) seg.push({ original: [], translation: [{ text: ` ${w}`, isFinal: true }] });
    seg.flush();
    return out;
  };

  it.each([
    ['de', 'den König Alfons II. der Keusche im 9. Jahrhundert gegangen ist.'],
    ['de', 'die Hl. Kammer der St. Salvator Kathedrale.'],
    ['en', 'the first Way of St. James in the city.'],
    ['fr', 'la chapelle de St. Jacques est ici.'],
    ['en', 'the architect J. Smith built it.'],
  ] as const)('%s: «%s» es una sola frase', (lang, text) => {
    expect(run(lang, text)).toEqual([text]);
  });

  it.each([
    ['en', 'It was built in 1388. The tower is later.'],
    ['de', 'Er baute sie 1388. Der Turm ist jünger.'],
    ['en', 'We saw Alfonso II. Then we left.'],
    ['fr', 'Bonjour. Bienvenue.'],
  ] as const)('%s: «%s» son dos', (lang, text) => {
    expect(run(lang, text)).toHaveLength(2);
  });

  it.each([
    ['en', ['These are unique rural buildings dating to more than 1,', '100 years ago.']],
    ['de', ['Das sind Kirchen von vor mehr als 1.', '100 Jahren.']],
  ] as const)('%s: una cifra con separador de miles no se parte', (lang, parts) => {
    const out: string[] = [];
    const seg = createSegmenter({
      lang,
      now: () => 0,
      uplinkMs: 0,
      streamStartWallMs: 0,
      onSegment: (x) => out.push(x.text),
    });
    for (const text of parts) seg.push({ original: [], translation: [{ text, isFinal: true }] });
    expect(out).toEqual([parts.join('')]);
  });

  it('un ordinal al final de verdad sale por la regla de silencio', () => {
    let now = 0;
    const out: string[] = [];
    const seg = createSegmenter({
      lang: 'de',
      now: () => now,
      uplinkMs: 0,
      streamStartWallMs: 0,
      onSegment: (x) => out.push(x.flushReason),
    });
    seg.push({ original: [], translation: [{ text: 'Das war Alfons II.', isFinal: true }] });
    expect(out).toEqual([]);
    now = SEGMENTER.silenceMs;
    seg.tick();
    expect(out).toEqual(['silence']);
  });
});

describe('regla de silencio a mitad de palabra', () => {
  const setup = () => {
    const c = { now: 0 };
    const out: string[] = [];
    const seg = createSegmenter({
      lang: 'es',
      textFrom: 'original',
      now: () => c.now,
      uplinkMs: 0,
      streamStartWallMs: 0,
      onSegment: (x) => out.push(x.text),
    });
    return { c, out, seg };
  };

  it('"el primer cam|ino" se corta antes de la palabra y no pierde texto', () => {
    const { c, out, seg } = setup();
    seg.push({ original: [src('el primer cam', 0, 800), src('ino', 800, 900, false)], translation: [] });
    c.now = SEGMENTER.silenceMs;
    seg.tick();
    expect(out).toEqual(['el primer']);
    seg.push({ original: [src('ino de Santiago.', 800, 1500)], translation: [] });
    expect(out).toEqual(['el primer', 'camino de Santiago.']);
  });

  it('con una sola palabra a medias, espera', () => {
    const { c, out, seg } = setup();
    seg.push({ original: [src('cam', 0, 300), src('ino', 300, 400, false)], translation: [] });
    c.now = SEGMENTER.silenceMs;
    seg.tick();
    expect(out).toEqual([]);
  });

  it('si lo pendiente es otra palabra, corta donde siempre', () => {
    const { c, out, seg } = setup();
    seg.push({ original: [src('el camino', 0, 800), src(' de', 800, 900, false)], translation: [] });
    c.now = SEGMENTER.silenceMs;
    seg.tick();
    expect(out).toEqual(['el camino']);
  });
});
