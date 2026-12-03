import type { TargetLang } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { condense } from '../src/condense';
import { SilenceTrimmer } from '../src/silence';
import { percentile, RollingWindow } from '../src/stats';

const GLOSSARY = ['Holy Chamber', 'Santullano', 'Alfonso II the Chaste', 'Also Kirche'];

describe('condense (BRIEFING §8.5, condensación ligera)', () => {
  it.each<[TargetLang, string, string]>([
    ['en', 'Well, the cathedral is very old.', 'The cathedral is very old.'],
    ['en', 'So, the cathedral is very old.', 'The cathedral is very old.'],
    ['en', 'Okay so, you know, the cathedral is old.', 'The cathedral is old.'],
    ['fr', 'Alors, la cathédrale est très ancienne.', 'La cathédrale est très ancienne.'],
    ['fr', 'Euh donc, la cathédrale.', 'La cathédrale.'],
    ['de', 'Also, die Kathedrale ist sehr alt.', 'Die Kathedrale ist sehr alt.'],
    ['de', 'Na ja, die Kathedrale.', 'Die Kathedrale.'],
    ['it', 'Allora, la cattedrale è antica.', 'La cattedrale è antica.'],
    ['pt', 'Então, a catedral é antiga.', 'A catedral é antiga.'],
  ])('muletilla inicial (%s): "%s"', (lang, input, expected) => {
    expect(condense(input, lang).text).toBe(expected);
  });

  it('repeticiones inmediatas, también con acentos y sin distinguir mayúsculas', () => {
    expect(condense('This is the the oldest church.', 'en').text).toBe('This is the oldest church.');
    expect(condense('È una una città città antica.', 'it').text).toBe('È una città antica.');
    // En fr y de no: "vous vous", "die die" pueden ser gramaticales (B26).
    expect(condense('Die die Kirche.', 'de').text).toBe('Die die Kirche.');
  });

  it('frases de relleno entre comas o al final', () => {
    expect(condense('We are, as I said, in the old town.', 'en').text).toBe('We are in the old town.');
    expect(condense('It is very old, as I was saying.', 'en').text).toBe('It is very old.');
    expect(condense('Nous sommes, comme je vous disais, dans la vieille ville.', 'fr').text).toBe(
      'Nous sommes dans la vieille ville.',
    );
    expect(condense('Wir sind, wie gesagt, in der Altstadt.', 'de').text).toBe('Wir sind in der Altstadt.');
  });

  it('nunca toca cifras, fechas ni términos del glosario', () => {
    for (const s of [
      'It was built in 1998 1998 by mistake.',
      'On 9 9 August.',
      'So 1200 years ago.',
      'Well 9th century.',
      'The 4 December 2026, as I said, is the demo.',
    ]) {
      const r = condense(s, 'en');
      expect((r.text.match(/\d/g) ?? []).join('')).toBe((s.match(/\d/g) ?? []).join(''));
    }
    // "Also Kirche" es un término: la muletilla "also" no se quita si forma parte de él.
    expect(condense('Also Kirche ist ein Name.', 'de', GLOSSARY).text).toBe('Also Kirche ist ein Name.');
    expect(condense('The Holy Chamber Chamber is here.', 'en', ['Holy Chamber Chamber']).text).toBe(
      'The Holy Chamber Chamber is here.',
    );
    expect(condense('This is the Holy Chamber.', 'en', GLOSSARY).text).toBe('This is the Holy Chamber.');
  });

  it('mide el ahorro y no deja el segmento vacío', () => {
    expect(condense('Well, the cathedral.', 'en').savedChars).toBe(6);
    expect(condense('Well.', 'en')).toEqual({ text: 'Well.', savedChars: 0 });
    expect(condense('Nothing to remove here.', 'en')).toEqual({ text: 'Nothing to remove here.', savedChars: 0 });
  });
});

describe('SilenceTrimmer', () => {
  const RATE = 1000; // 1 muestra = 1 ms, para leer fácil
  const tone = (n: number) => new Int16Array(n).fill(3000);
  const quiet = (n: number) => new Int16Array(n);
  const join = (parts: Int16Array[]) => parts.reduce((n, p) => n + p.length, 0);

  it('deja como mucho `keepMs` de silencio en cada borde', () => {
    const t = new SilenceTrimmer({ sampleRate: RATE, keepMs: 80 });
    const out = [t.push(quiet(300)), t.push(tone(500)), t.push(quiet(600)), t.end()];
    expect(join(out)).toBe(80 + 500 + 80);
    expect(t.trimmedSamples).toBe(220 + 520);
  });

  it('agresivo (20 ms) y en trozos pequeños', () => {
    const t = new SilenceTrimmer({ sampleRate: RATE, keepMs: 20 });
    const out: Int16Array[] = [];
    for (let i = 0; i < 10; i++) out.push(t.push(quiet(10)));
    for (let i = 0; i < 30; i++) out.push(t.push(tone(10)));
    for (let i = 0; i < 20; i++) out.push(t.push(quiet(10)));
    out.push(t.end());
    expect(join(out)).toBe(20 + 300 + 20);
  });

  it('las pausas internas no se recortan', () => {
    const t = new SilenceTrimmer({ sampleRate: RATE, keepMs: 20 });
    const out = [t.push(tone(100)), t.push(quiet(300)), t.push(tone(100)), t.push(quiet(50)), t.end()];
    expect(join(out)).toBe(100 + 300 + 100 + 20);
  });

  it('un segmento todo silencio no emite nada; sin silencio no recorta', () => {
    const a = new SilenceTrimmer({ sampleRate: RATE, keepMs: 80 });
    expect(join([a.push(quiet(500)), a.end()])).toBe(0);
    const b = new SilenceTrimmer({ sampleRate: RATE, keepMs: 80 });
    expect(join([b.push(tone(700)), b.end()])).toBe(700);
    expect(b.trimmedSamples).toBe(0);
  });
});

describe('RollingWindow', () => {
  it('p50/p95/máx de los últimos 60 s y totales de la sesión', () => {
    let t = 0;
    const w = new RollingWindow({ now: () => t });
    expect([w.percentile(50), w.percentile(95), w.max(), w.count]).toEqual([0, 0, 0, 0]);
    for (let i = 1; i <= 100; i++) {
      w.add(i * 10);
      t += 100;
    }
    expect(w.percentile(50)).toBe(500);
    expect(w.percentile(95)).toBe(950);
    expect(w.max()).toBe(1000);
    t += 60_000;
    w.add(7);
    expect(w.count).toBe(1);
    expect(w.percentile(95)).toBe(7);
    expect(w.total()).toEqual({ count: 101, p50: 500, p95: 950, max: 1000 });
  });

  it('percentil por rango más cercano', () => {
    expect(percentile([], 95)).toBe(0);
    expect(percentile([5], 50)).toBe(5);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2);
    expect(percentile([1, 2, 3, 4], 100)).toBe(4);
  });
});

describe('condensación sin cambiar el sentido (B26)', () => {
  it.each([
    ['en', 'So far we have seen the church.'],
    ['en', 'Well into the 12th century it was rebuilt.'],
    ['en', 'You know the Camino starts here.'],
    ['pt', 'Bem perto fica a catedral.'],
    ['fr', 'Vous vous trouvez devant la cathédrale.'],
    ['de', 'Die Frau, die die Kirche baute.'],
    ['de', 'Das Haus, das das Museum beherbergt.'],
  ] as const)('%s: «%s» no se toca', (lang, text) => {
    expect(condense(text, lang).text).toBe(text);
  });

  it('las muletillas con coma y las repeticiones en inglés siguen fuera', () => {
    expect(condense('So, the the cathedral is old.', 'en').text).toBe('The cathedral is old.');
    expect(condense('Bon, la cathédrale est ici.', 'fr').text).toBe('La cathédrale est ici.');
  });
});
